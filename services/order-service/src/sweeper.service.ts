import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService, RedisService, sendNotification } from '@ghar-ka-khana/service-kit';
import { broadcastOrderEvent, ORDER_FULL_INCLUDE, restoreOrderStock, type OrderFull } from './order-mappers';
import { PaymentClient } from './payment.client';

const SWEEP_INTERVAL_MS = 60_000;
const LEADER_LOCK_TTL_SECONDS = 55;

@Injectable()
export class SweeperService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SweeperService.name);
  private readonly instanceId = randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly payments: PaymentClient,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, SWEEP_INTERVAL_MS);
    this.timer.unref?.();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const leader = await this.redis.setIfNotExists(
        'lock:order-sweeper',
        this.instanceId,
        LEADER_LOCK_TTL_SECONDS,
      );
      if (!leader) return;
      await this.expireSellerResponses();
      await this.expireCustomMeals();
      await this.retryPendingRefunds();
      await this.retryPendingSettlements();
    } catch (error) {
      this.logger.error(`Sweeper tick failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async expireSellerResponses(): Promise<void> {
    const now = new Date();
    const overdue = await this.prisma.order.findMany({
      where: { status: 'PENDING_SELLER_APPROVAL', sellerResponseDeadline: { lt: now } },
      include: ORDER_FULL_INCLUDE,
      take: 25,
    });
    for (const order of overdue) {
      try {
        const updated = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.order.updateMany({
            where: { id: order.id, status: 'PENDING_SELLER_APPROVAL' },
            data: {
              status: 'SELLER_REJECTED',
              rejectedAt: now,
              cancelledAt: now,
              cancelledByRole: 'SELLER',
              cancellationReason: 'Kitchen did not respond in time',
            },
          });
          if (claimed.count === 0) return null;
          await restoreOrderStock(tx, order.items);
          return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
        });
        if (!updated) continue;

        await this.payments.releaseCoupon(order.id);
        if (order.paymentMethod !== 'COD' && ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus)) {
          try {
            const refund = await this.payments.refundOrder({
              orderId: order.id,
              reason: 'Kitchen did not respond in time',
            });
            if (refund.refunded) {
              await this.prisma.order.update({
                where: { id: order.id },
                data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
              });
            }
          } catch (error) {
            this.logger.warn(`Refund deferred for expired order ${order.id}: ${(error as Error).message}`);
          }
        }
        await sendNotification(this.prisma, {
          userId: order.customerId,
          type: 'ORDER_UPDATE',
          title: 'Order auto-cancelled',
          body: `The kitchen did not respond in time for order ${order.orderNumber}. Any payment will be refunded.`,
          data: { orderId: order.id },
        });
        await broadcastOrderEvent(
          [`order:${order.id}`, `user:${order.customerId}`, `seller:${order.seller.userId}`],
          'order:updated',
          { orderId: order.id, status: 'SELLER_REJECTED' },
        );
      } catch (error) {
        this.logger.error(`Failed to expire order ${order.id}: ${(error as Error).message}`);
      }
    }
  }

  private async expireCustomMeals(): Promise<void> {
    const now = new Date();
    const expiredRequests = await this.prisma.customMealRequest.findMany({
      where: { status: { in: ['OPEN', 'BIDDING'] }, expiresAt: { lt: now } },
      select: { id: true, customerId: true, title: true, seller: { select: { userId: true } } },
      take: 50,
    });
    for (const request of expiredRequests) {
      const updated = await this.prisma.customMealRequest.updateMany({
        where: { id: request.id, status: { in: ['OPEN', 'BIDDING'] } },
        data: { status: 'EXPIRED' },
      });
      if (updated.count === 0) continue;
      await this.prisma.customMealBid.updateMany({
        where: { requestId: request.id, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: now },
      });
      await sendNotification(this.prisma, {
        userId: request.customerId,
        type: 'ORDER_UPDATE',
        title: 'Custom meal request expired',
        body: `"${request.title}" expired without an accepted bid. You can create a new request.`,
        data: { requestId: request.id },
      });
      const rooms = [`custom-meal:${request.id}`, `user:${request.customerId}`];
      if (request.seller?.userId) rooms.push(`seller:${request.seller.userId}`);
      await broadcastOrderEvent(rooms, 'custom-meal:updated', { requestId: request.id, status: 'EXPIRED' });
    }
    await this.prisma.customMealBid.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', respondedAt: now },
    });
  }

  private async retryPendingRefunds(): Promise<void> {
    const cutoff = new Date(Date.now() - 2 * 60 * 1000);
    const stuck = await this.prisma.order.findMany({
      where: {
        status: { in: ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN', 'SELLER_REJECTED'] },
        paymentMethod: { not: 'COD' },
        paymentStatus: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] },
        cancelledAt: { lt: cutoff },
      },
      take: 10,
    });
    for (const order of stuck) {
      try {
        const refund = await this.payments.refundOrder({
          orderId: order.id,
          reason: order.cancellationReason ?? 'Auto refund retry',
        });
        if (refund.refunded) {
          await this.prisma.order.update({
            where: { id: order.id },
            data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
          });
          await broadcastOrderEvent([`order:${order.id}`, `user:${order.customerId}`], 'order:updated', {
            orderId: order.id,
            status: 'REFUNDED',
          });
        }
      } catch (error) {
        this.logger.warn(`Refund retry failed for order ${order.id}: ${(error as Error).message}`);
      }
    }
  }

  private async retryPendingSettlements(): Promise<void> {
    const cutoff = new Date(Date.now() - 2 * 60 * 1000);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const delivered = await this.prisma.order.findMany({
      where: { status: 'DELIVERED', deliveredAt: { lt: cutoff, gte: since } },
      select: { id: true, orderNumber: true },
      orderBy: { deliveredAt: 'desc' },
      take: 50,
    });
    for (const order of delivered) {
      const key = `settled:${order.id}`;
      if (await this.redis.exists(key)) continue;
      try {
        await this.payments.settleOrder(order.id);
        await this.redis.set(key, '1', 30 * 24 * 60 * 60);
      } catch (error) {
        this.logger.warn(`Settlement retry failed for order ${order.orderNumber}: ${(error as Error).message}`);
      }
    }
  }
}

