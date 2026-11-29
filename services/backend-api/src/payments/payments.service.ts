import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { createHmac } from 'crypto';
import { KitchenGateway } from '../kitchen/kitchen.gateway';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kitchenGateway: KitchenGateway,
  ) {}

  async initiateCheckout(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }
    if (order.paymentStatus === PaymentStatus.PAID) {
      throw new BadRequestException('Order is already paid');
    }

    const customerWebOrigin = (process.env.CUSTOMER_WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const checkoutUrl = `${customerWebOrigin}/orders/${order.id}?checkout=payhere-sandbox`;
    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'PAYHERE_SANDBOX',
        method: order.paymentMethod,
        status: PaymentStatus.PENDING,
        amountMinor: order.totalMinor,
        currency: order.currency,
        checkoutUrl,
      },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: PaymentStatus.PENDING },
    });

    return {
      paymentId: payment.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      provider: payment.provider,
      checkoutUrl,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    };
  }

  verifyWebhookSignature(payload: string, signature?: string): boolean {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET ?? 'dev-payhere-webhook-secret';
    if (!signature) return process.env.NODE_ENV !== 'production';
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    return expected === signature;
  }

  async handleWebhook(
    body: { orderId: string; status: 'PAID' | 'FAILED'; providerRef: string },
    signature?: string,
  ) {
    if (!this.verifyWebhookSignature(JSON.stringify(body), signature)) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }

    const existingRef = await this.prisma.payment.findUnique({
      where: { providerRef: body.providerRef },
    });
    if (existingRef) {
      return { ok: true, idempotent: true };
    }

    const order = await this.prisma.order.findUnique({
      where: { id: body.orderId },
      include: { items: { include: { modifiers: true } } },
    });
    if (!order) {
      throw new NotFoundException(`Order ${body.orderId} not found`);
    }

    const latestPayment = await this.prisma.payment.findFirst({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
    });

    const newPaymentStatus = body.status === 'PAID' ? PaymentStatus.PAID : PaymentStatus.FAILED;
    const promoteToKitchen =
      body.status === 'PAID' && order.status === OrderStatus.PENDING_PAYMENT;

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      if (latestPayment) {
        await tx.payment.update({
          where: { id: latestPayment.id },
          data: {
            status: newPaymentStatus,
            providerRef: body.providerRef,
            transactions: {
              create: {
                eventType: `WEBHOOK_${body.status}`,
                amountMinor: order.totalMinor,
                rawPayload: body as unknown as object,
              },
            },
          },
        });
      }

      return tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: newPaymentStatus,
          status: promoteToKitchen ? OrderStatus.NEW : order.status,
          statusHistory: promoteToKitchen
            ? {
                create: {
                  status: OrderStatus.NEW,
                  note: 'Online payment verified via webhook; sent to kitchen',
                  changedBy: 'payment-webhook',
                },
              }
            : undefined,
        },
        include: { items: { include: { modifiers: true } } },
      });
    });

    if (promoteToKitchen) {
      this.kitchenGateway.emitOrderCreated({
        ...updatedOrder,
        orderType: updatedOrder.orderType as never,
        channel: updatedOrder.channel as never,
        status: updatedOrder.status as never,
        paymentStatus: updatedOrder.paymentStatus as never,
        paymentMethod: updatedOrder.paymentMethod as never,
        createdAt: updatedOrder.createdAt.toISOString(),
        updatedAt: updatedOrder.updatedAt.toISOString(),
      });
    }

    return { ok: true, orderId: updatedOrder.id, paymentStatus: updatedOrder.paymentStatus };
  }
}
