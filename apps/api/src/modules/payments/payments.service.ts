import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Order, Payment } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import type { VerifyRazorpayDto } from './payments.dto';
import {
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './razorpay.util';

/**
 * Razorpay payments (test mode first).
 *
 * Flow: POST /payments/razorpay/order creates a Razorpay order via REST
 * (Basic auth, amount = order.totalPaise) and returns keyId +
 * razorpayOrderId for Checkout; the client then POSTs
 * /payments/razorpay/verify with the checkout signature, which is
 * HMAC-verified server-side before the order flips to PAID. The webhook
 * (payment.captured / order.paid / payment.failed) is the backstop for
 * clients that die mid-checkout.
 *
 * Without RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET the API is in demo mode:
 * order creation reports configured:false and never marks anything paid;
 * POST /payments/demo/confirm (non-production only) is the explicit demo
 * fallback. No fake "paid" states anywhere else.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private keyId(): string | null {
    return process.env.RAZORPAY_KEY_ID?.trim() || null;
  }

  private keySecret(): string | null {
    return process.env.RAZORPAY_KEY_SECRET?.trim() || null;
  }

  /** True only when both Razorpay keys are present. */
  isConfigured(): boolean {
    return Boolean(this.keyId() && this.keySecret());
  }

  private async requireBuyerOrder(user: AuthUser, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { buyer: { select: { id: true, name: true, email: true } } },
    });
    // 404 for other people's orders (don't confirm existence); admins may
    // inspect but payment actions stay with the buyer.
    if (!order || order.buyerId !== user.id) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  /**
   * POST /payments/razorpay/order — create (or reuse) the Razorpay order
   * for a PENDING_PAYMENT ShopOn order. Reusing the pending payment row
   * for the same order+amount keeps double-taps/retries idempotent.
   */
  async createRazorpayOrder(user: AuthUser, orderId: string) {
    const order = await this.requireBuyerOrder(user, orderId);
    if (order.status === 'PAID') {
      throw new BadRequestException('Order is already paid');
    }
    if (order.status !== 'PENDING_PAYMENT') {
      throw new BadRequestException(
        `Order is ${order.status} and cannot be paid`,
      );
    }
    const keyId = this.keyId();
    const secret = this.keySecret();
    if (!keyId || !secret) {
      return {
        mode: 'demo' as const,
        configured: false as const,
        orderId: order.id,
        amountPaise: order.totalPaise,
        currency: 'INR',
        message:
          'Razorpay test keys not configured on the API ' +
          '(RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET). Order left unpaid; ' +
          'use POST /payments/demo/confirm for the demo fallback.',
      };
    }

    const existing = await this.prisma.payment.findFirst({
      where: {
        orderId: order.id,
        provider: 'razorpay',
        status: 'PENDING',
        amountPaise: order.totalPaise,
        providerOrderId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing?.providerOrderId) {
      return this.checkoutPayload(keyId, order, existing.providerOrderId);
    }

    const razorpayOrder = await this.callRazorpayCreateOrder(
      keyId,
      secret,
      order,
    );
    await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'razorpay',
        providerRef: razorpayOrder.id,
        providerOrderId: razorpayOrder.id,
        status: 'PENDING',
        amountPaise: order.totalPaise,
        idempotencyKey: `razorpay-order:${razorpayOrder.id}`,
      },
    });
    return this.checkoutPayload(keyId, order, razorpayOrder.id);
  }

  private checkoutPayload(keyId: string, order: Order & {
    buyer: { name: string | null; email: string | null };
  }, razorpayOrderId: string) {
    return {
      mode: 'razorpay-test' as const,
      configured: true as const,
      keyId,
      razorpayOrderId,
      amountPaise: order.totalPaise,
      currency: 'INR',
      orderId: order.id,
      prefill: {
        name: order.buyer.name ?? '',
        email: order.buyer.email ?? '',
      },
    };
  }

  private async callRazorpayCreateOrder(
    keyId: string,
    secret: string,
    order: Order,
  ): Promise<{ id: string; amount: number; currency: string }> {
    let res: Response;
    try {
      res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization:
            'Basic ' + Buffer.from(`${keyId}:${secret}`).toString('base64'),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: order.totalPaise,
          currency: 'INR',
          receipt: order.id,
          notes: { shoponOrderId: order.id, buyerId: order.buyerId },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      this.logger.warn(`Razorpay order create failed: ${String(err)}`);
      throw new BadGatewayException('Could not reach Razorpay; try again');
    }
    const body = (await res.json().catch(() => null)) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    } | null;
    if (!res.ok || !body?.id) {
      this.logger.warn(
        `Razorpay order create rejected (${res.status}): ${body?.error?.description ?? 'unknown'}`,
      );
      throw new BadGatewayException(
        body?.error?.description ?? 'Razorpay rejected the order',
      );
    }
    return { id: body.id, amount: body.amount ?? order.totalPaise, currency: body.currency ?? 'INR' };
  }

  /**
   * POST /payments/razorpay/verify — HMAC-check the checkout signature,
   * then mark payment SUCCEEDED + order PAID. Idempotent when already
   * paid with the same Razorpay payment id.
   */
  async verifyRazorpay(user: AuthUser, dto: VerifyRazorpayDto) {
    const secret = this.keySecret();
    if (!secret || !this.keyId()) {
      throw new BadRequestException(
        'Razorpay is not configured on the API; cannot verify payment',
      );
    }
    const order = await this.requireBuyerOrder(user, dto.orderId);

    const payment = await this.prisma.payment.findFirst({
      where: {
        orderId: order.id,
        provider: 'razorpay',
        providerOrderId: dto.razorpayOrderId,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!payment) {
      throw new BadRequestException(
        'No Razorpay payment found for this order; create one first',
      );
    }
    if (payment.amountPaise !== order.totalPaise) {
      throw new BadRequestException('Payment amount does not match the order total');
    }
    const valid = verifyRazorpayCheckoutSignature({
      razorpayOrderId: dto.razorpayOrderId,
      razorpayPaymentId: dto.razorpayPaymentId,
      razorpaySignature: dto.razorpaySignature,
      secret,
    });
    if (!valid) {
      // No status change on a bad signature — ever.
      throw new BadRequestException('Invalid payment signature');
    }
    if (
      order.status === 'PAID' &&
      payment.status === 'SUCCEEDED' &&
      payment.providerPaymentId === dto.razorpayPaymentId
    ) {
      return { ok: true, alreadyPaid: true, orderId: order.id, status: order.status };
    }
    await this.markPaid(order, payment, dto.razorpayPaymentId, dto.method);
    return { ok: true, alreadyPaid: false, orderId: order.id, status: 'PAID' };
  }

  /**
   * POST /payments/razorpay/webhook — signature over the RAW body with
   * RAZORPAY_WEBHOOK_SECRET. Handles payment.captured / order.paid /
   * payment.failed. Returns {ok:true} for valid signatures (even for
   * events we ignore) so Razorpay stops retrying.
   */
  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!secret) {
      throw new BadRequestException('Webhook secret not configured');
    }
    if (
      !signature ||
      !verifyRazorpayWebhookSignature({ rawBody, signature, secret })
    ) {
      throw new BadRequestException('Invalid webhook signature');
    }
    let event: {
      event?: string;
      payload?: {
        payment?: { entity?: Record<string, unknown> };
        order?: { entity?: Record<string, unknown> };
      };
    };
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid webhook payload');
    }
    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;
    const razorpayOrderId =
      (typeof paymentEntity?.order_id === 'string' && paymentEntity.order_id) ||
      (typeof orderEntity?.id === 'string' && orderEntity.id) ||
      null;
    const razorpayPaymentId =
      typeof paymentEntity?.id === 'string' ? paymentEntity.id : null;
    const method =
      typeof paymentEntity?.method === 'string' ? paymentEntity.method : undefined;

    if (razorpayOrderId && (event.event === 'payment.captured' || event.event === 'order.paid')) {
      const payment = await this.prisma.payment.findFirst({
        where: { provider: 'razorpay', providerOrderId: razorpayOrderId },
        include: { order: true },
        orderBy: { createdAt: 'desc' },
      });
      if (payment && payment.order.status !== 'PAID') {
        // Cross-check amount when Razorpay sends it (paise).
        const amount = paymentEntity?.amount ?? orderEntity?.amount;
        if (typeof amount === 'number' && amount !== payment.amountPaise) {
          this.logger.warn(
            `Webhook amount mismatch for ${razorpayOrderId}: ${amount} != ${payment.amountPaise}`,
          );
          return { ok: true, ignored: 'amount_mismatch' };
        }
        await this.markPaid(
          payment.order,
          payment,
          razorpayPaymentId ?? payment.providerPaymentId ?? '',
          method,
        );
      }
    } else if (razorpayOrderId && event.event === 'payment.failed') {
      await this.prisma.payment.updateMany({
        where: {
          provider: 'razorpay',
          providerOrderId: razorpayOrderId,
          status: 'PENDING',
        },
        data: {
          status: 'FAILED',
          ...(razorpayPaymentId ? { providerPaymentId: razorpayPaymentId } : {}),
          ...(method ? { method } : {}),
        },
      });
    }
    return { ok: true };
  }

  /**
   * POST /payments/demo/confirm — explicit demo fallback, ONLY when
   * Razorpay keys are absent and not in production. Marks the order paid
   * with provider 'demo' so it's never confused with a real capture.
   */
  async demoConfirm(user: AuthUser, orderId: string) {
    if (this.isConfigured() || process.env.NODE_ENV === 'production') {
      throw new ForbiddenException(
        'Demo payment confirmation is disabled (Razorpay configured or production)',
      );
    }
    const order = await this.requireBuyerOrder(user, orderId);
    if (order.status === 'PAID') {
      return { ok: true, alreadyPaid: true, mode: 'demo', orderId: order.id, status: order.status };
    }
    if (order.status !== 'PENDING_PAYMENT') {
      throw new BadRequestException(`Order is ${order.status} and cannot be paid`);
    }
    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'demo',
        status: 'PENDING',
        amountPaise: order.totalPaise,
      },
    });
    await this.markPaid(order, payment, `demo_${payment.id}`, 'demo');
    return { ok: true, alreadyPaid: false, mode: 'demo', orderId: order.id, status: 'PAID' };
  }

  /** Flip payment+order to paid and notify buyer and seller. */
  private async markPaid(
    order: Order,
    payment: Payment,
    providerPaymentId: string,
    method?: string,
  ) {
    await this.prisma.$transaction([
      this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'SUCCEEDED',
          providerPaymentId: providerPaymentId || payment.providerPaymentId,
          ...(method ? { method } : {}),
        },
      }),
      this.prisma.order.update({
        where: { id: order.id },
        data: { status: 'PAID' },
      }),
      this.prisma.notification.create({
        data: {
          userId: order.buyerId,
          type: 'order_update',
          title: 'Payment successful',
          body: `Your payment for order ${order.id} (₹${(order.totalPaise / 100).toFixed(2)}) was received.`,
        },
      }),
      this.prisma.notification.create({
        data: {
          userId: order.sellerId,
          type: 'order_update',
          title: 'Order paid',
          body: `Order ${order.id} (₹${(order.totalPaise / 100).toFixed(2)}) has been paid. Please ship it.`,
        },
      }),
    ]);
  }

  /**
   * HTML for GET /payments/razorpay/checkout/:orderId (JWT-authed).
   * Loads Razorpay Checkout; on success it deep-links back to the app
   * (shopon://payment-result?...) with the ids+signature, and the app
   * calls POST /payments/razorpay/verify with its own JWT — so no token
   * is ever embedded in this page. Demo mode explains itself instead.
   */
  async checkoutPageHtml(user: AuthUser, orderId: string): Promise<string> {
    const result = await this.createRazorpayOrder(user, orderId);
    if (!result.configured) {
      return pageShell(
        'Demo payment mode',
        `<h1>Demo payment mode</h1>
         <p>Razorpay test keys are not configured on the API yet, so no
         real checkout can open. This order has <strong>not</strong> been
         paid.</p>
         <p>Order: ${escapeHtml(result.orderId)}<br>
         Amount: ₹${(result.amountPaise / 100).toFixed(2)}</p>
         <p>Set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (test keys) in
         apps/api/.env and restart the API, or use the app's demo
         payment confirmation.</p>`,
      );
    }
    const options = {
      key: result.keyId,
      amount: result.amountPaise,
      currency: result.currency,
      name: 'ShopOn',
      description: `Order ${result.orderId}`,
      order_id: result.razorpayOrderId,
      prefill: result.prefill,
      theme: { color: '#f4005f' },
    };
    return pageShell(
      'ShopOn checkout',
      `<h1>ShopOn checkout</h1>
       <p>Opening secure Razorpay checkout for ₹${(result.amountPaise / 100).toFixed(2)}…</p>
       <p id="status">If nothing opens, check your connection and reload.</p>
       <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
       <script>
         var options = ${JSON.stringify(options)};
         options.handler = function (response) {
           var qs = new URLSearchParams({
             orderId: ${JSON.stringify(result.orderId)},
             razorpay_order_id: response.razorpay_order_id || '',
             razorpay_payment_id: response.razorpay_payment_id || '',
             razorpay_signature: response.razorpay_signature || ''
           });
           document.getElementById('status').textContent =
             'Payment done. Returning to the ShopOn app…';
           window.location.href = 'shopon://payment-result?' + qs.toString();
         };
         options.modal = {
           ondismiss: function () {
             document.getElementById('status').textContent =
               'Checkout closed. You can reopen it from the app; this order is not paid yet.';
             window.location.href = 'shopon://payment-result?orderId=' +
               encodeURIComponent(${JSON.stringify(result.orderId)}) + '&cancelled=1';
           }
         };
         new Razorpay(options).open();
       </script>`,
    );
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pageShell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 2rem auto; max-width: 28rem;
         padding: 0 1rem; color: #111827; line-height: 1.5; }
  h1 { color: #f4005f; font-size: 1.4rem; }
</style>
</head>
<body>${body}</body>
</html>`;
}
