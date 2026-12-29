import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CreateRazorpayOrderDto,
  DemoConfirmDto,
  VerifyRazorpayDto,
} from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Create/reuse a Razorpay order for checkout (or report demo mode). */
  @Post('razorpay/order')
  @UseGuards(JwtAuthGuard)
  createOrder(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRazorpayOrderDto,
  ) {
    return this.payments.createRazorpayOrder(user, dto.orderId);
  }

  /** Verify the Razorpay checkout signature and mark the order PAID. */
  @Post('razorpay/verify')
  @UseGuards(JwtAuthGuard)
  verify(@CurrentUser() user: AuthUser, @Body() dto: VerifyRazorpayDto) {
    return this.payments.verifyRazorpay(user, dto);
  }

  /**
   * Razorpay webhook (no JWT — HMAC over the raw body instead; main.ts
   * stashes rawBody on the request). Point the Razorpay dashboard
   * webhook at POST /payments/razorpay/webhook.
   */
  @Post('razorpay/webhook')
  webhook(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    if (!req.rawBody) {
      throw new BadRequestException('Raw body unavailable for webhook');
    }
    return this.payments.handleWebhook(req.rawBody, signature);
  }

  /** Demo-only payment confirmation (keys absent + non-production). */
  @Post('demo/confirm')
  @UseGuards(JwtAuthGuard)
  demoConfirm(@CurrentUser() user: AuthUser, @Body() dto: DemoConfirmDto) {
    return this.payments.demoConfirm(user, dto.orderId);
  }

  /**
   * Hosted checkout page (open in a WebView/browser with the buyer's
   * JWT). Deep-links back to shopon://payment-result on completion;
   * the app then calls POST /payments/razorpay/verify.
   */
  @Get('razorpay/checkout/:orderId')
  @UseGuards(JwtAuthGuard)
  async checkoutPage(
    @CurrentUser() user: AuthUser,
    @Param('orderId') orderId: string,
    @Res() res: Response,
  ) {
    const html = await this.payments.checkoutPageHtml(user, orderId);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }
}
