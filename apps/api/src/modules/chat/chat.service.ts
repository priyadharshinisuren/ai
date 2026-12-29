import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MessageThread } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import {
  productSummary,
  sellerSummary,
  sellerSummarySelect,
} from '../catalog/catalog.views';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import type { CreateThreadDto } from './chat.dto';

const THREAD_INCLUDE = {
  buyer: { select: sellerSummarySelect },
  seller: { select: sellerSummarySelect },
  product: true,
  messages: { orderBy: { createdAt: 'desc' as const }, take: 1 },
} as const;

type ThreadRow = MessageThread & {
  buyer: Parameters<typeof sellerSummary>[0];
  seller: Parameters<typeof sellerSummary>[0];
  product: Parameters<typeof productSummary>[0] | null;
  messages: { id: string; senderId: string; body: string; createdAt: Date }[];
};

/**
 * Buyer <-> seller direct messages. REST is the source of truth;
 * Socket.IO `dm_message`/`dm_unread` events (user:<id> rooms) are a
 * live hint for clients already connected.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RealtimeEventsService,
  ) {}

  private threadView(thread: ThreadRow, meId: string) {
    const iAmBuyer = thread.buyerId === meId;
    const other = iAmBuyer ? thread.seller : thread.buyer;
    const last = thread.messages[0];
    return {
      id: thread.id,
      buyerId: thread.buyerId,
      sellerId: thread.sellerId,
      productId: thread.productId,
      product: thread.product ? productSummary(thread.product) : null,
      otherUser: sellerSummary(other),
      unread: iAmBuyer ? thread.buyerUnread : thread.sellerUnread,
      lastMessage: last
        ? {
            id: last.id,
            senderId: last.senderId,
            body: last.body,
            createdAt: last.createdAt.toISOString(),
          }
        : null,
      lastMessageAt: thread.lastMessageAt?.toISOString() ?? null,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
    };
  }

  /** POST /chat/threads — get-or-create a thread with a seller. */
  async createThread(user: AuthUser, dto: CreateThreadDto) {
    if (dto.sellerId === user.id) {
      throw new BadRequestException('You cannot message yourself');
    }
    const seller = await this.prisma.user.findUnique({
      where: { id: dto.sellerId },
      select: { id: true, accountType: true, suspended: true },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    if (seller.accountType !== 'SELLER' && seller.accountType !== 'ADMIN') {
      throw new BadRequestException('That user is not a seller');
    }
    if (dto.productId) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.productId },
        select: { id: true },
      });
      if (!product) throw new BadRequestException('Unknown productId');
    }
    // Explicit findFirst: the unique index treats NULL product_id as
    // distinct, so upsert alone can't dedupe the no-product thread.
    const existing = await this.prisma.messageThread.findFirst({
      where: {
        buyerId: user.id,
        sellerId: dto.sellerId,
        productId: dto.productId ?? null,
      },
      include: THREAD_INCLUDE,
    });
    if (existing) return this.threadView(existing, user.id);
    try {
      const created = await this.prisma.messageThread.create({
        data: {
          buyerId: user.id,
          sellerId: dto.sellerId,
          productId: dto.productId ?? null,
        },
        include: THREAD_INCLUDE,
      });
      return this.threadView(created, user.id);
    } catch (err) {
      // Concurrent create hit the unique index — return the winner.
      if ((err as { code?: string })?.code === 'P2002') {
        const winner = await this.prisma.messageThread.findFirstOrThrow({
          where: {
            buyerId: user.id,
            sellerId: dto.sellerId,
            productId: dto.productId ?? null,
          },
          include: THREAD_INCLUDE,
        });
        return this.threadView(winner, user.id);
      }
      throw err;
    }
  }

  /** GET /chat/threads — my threads as buyer or seller, newest first. */
  async listThreads(user: AuthUser) {
    const rows = await this.prisma.messageThread.findMany({
      where: { OR: [{ buyerId: user.id }, { sellerId: user.id }] },
      include: THREAD_INCLUDE,
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    });
    const items = rows.map((t) => this.threadView(t, user.id));
    return {
      items,
      unreadCount: items.reduce((sum, t) => sum + t.unread, 0),
    };
  }

  private async requireParticipant(user: AuthUser, threadId: string) {
    const thread = await this.prisma.messageThread.findUnique({
      where: { id: threadId },
      include: THREAD_INCLUDE,
    });
    if (!thread) throw new NotFoundException('Thread not found');
    if (thread.buyerId !== user.id && thread.sellerId !== user.id) {
      throw new ForbiddenException('You are not part of this conversation');
    }
    return thread;
  }

  /** GET /chat/threads/:id/messages — also marks the thread read for me. */
  async listMessages(user: AuthUser, threadId: string, limit = 50) {
    const thread = await this.requireParticipant(user, threadId);
    const iAmBuyer = thread.buyerId === user.id;
    const [messages] = await Promise.all([
      this.prisma.directMessage.findMany({
        where: { threadId },
        orderBy: { createdAt: 'asc' },
        take: Math.min(Math.max(limit, 1), 200),
      }),
      this.prisma.messageThread.update({
        where: { id: threadId },
        data: iAmBuyer ? { buyerUnread: 0 } : { sellerUnread: 0 },
      }),
      this.prisma.directMessage.updateMany({
        where: { threadId, senderId: { not: user.id }, readAt: null },
        data: { readAt: new Date() },
      }),
    ]);
    return {
      thread: this.threadView({ ...thread, buyerUnread: iAmBuyer ? 0 : thread.buyerUnread, sellerUnread: iAmBuyer ? thread.sellerUnread : 0 }, user.id),
      items: messages.map((m) => ({
        id: m.id,
        threadId: m.threadId,
        senderId: m.senderId,
        body: m.body,
        readAt: m.readAt?.toISOString() ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /** POST /chat/threads/:id/messages — send + notify + realtime emit. */
  async sendMessage(user: AuthUser, threadId: string, body: string) {
    const thread = await this.requireParticipant(user, threadId);
    const text = body.trim();
    if (!text) throw new BadRequestException('Message body is required');
    const iAmBuyer = thread.buyerId === user.id;
    const otherId = iAmBuyer ? thread.sellerId : thread.buyerId;
    const now = new Date();
    const [message, updated] = await this.prisma.$transaction([
      this.prisma.directMessage.create({
        data: { threadId, senderId: user.id, body: text },
      }),
      this.prisma.messageThread.update({
        where: { id: threadId },
        data: {
          lastMessageAt: now,
          ...(iAmBuyer
            ? { sellerUnread: { increment: 1 } }
            : { buyerUnread: { increment: 1 } }),
        },
      }),
      this.prisma.notification.create({
        data: {
          userId: otherId,
          type: 'message',
          title: `New message from ${user.name ?? 'a ShopOn user'}`,
          body: text.slice(0, 140),
        },
      }),
    ]);
    const view = {
      id: message.id,
      threadId: message.threadId,
      senderId: message.senderId,
      body: message.body,
      readAt: null,
      createdAt: message.createdAt.toISOString(),
    };
    this.events.emitToUser(otherId, 'dm_message', {
      threadId,
      message: view,
    });
    this.events.emitToUser(otherId, 'dm_unread', {
      threadId,
      unread: iAmBuyer ? updated.sellerUnread : updated.buyerUnread,
    });
    return view;
  }
}
