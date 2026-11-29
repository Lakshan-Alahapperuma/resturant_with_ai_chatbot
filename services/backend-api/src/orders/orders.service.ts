import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import type { OrderDto } from '@restaurant/shared-types';
import type { CreateOrderInput, UpdateOrderStatusInput } from '@restaurant/validation';
import { CartService, type CartIdentity } from '../cart/cart.service';
import { KitchenGateway } from '../kitchen/kitchen.gateway';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
    private readonly kitchenGateway: KitchenGateway,
  ) {}

  private mapOrder(order: {
    id: string;
    orderNumber: string;
    orderType: string;
    channel: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    tableNumber: string | null;
    deliveryAddress: string | null;
    customerNotes: string | null;
    currency: string;
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    serviceChargeMinor: number;
    totalMinor: number;
    createdAt: Date;
    updatedAt: Date;
    items: {
      id: string;
      menuItemId: string;
      itemNameSnapshot: string;
      quantity: number;
      unitPriceMinor: number;
      lineTotalMinor: number;
      specialInstructions: string | null;
      modifiers: { nameSnapshot: string; priceMinorSnapshot: number }[];
    }[];
  }): OrderDto {
    return {
      ...order,
      orderType: order.orderType as OrderDto['orderType'],
      channel: order.channel as OrderDto['channel'],
      status: order.status as OrderDto['status'],
      paymentStatus: order.paymentStatus as OrderDto['paymentStatus'],
      paymentMethod: order.paymentMethod as OrderDto['paymentMethod'],
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  async createOrder(identity: CartIdentity, input: CreateOrderInput): Promise<OrderDto> {
    if (input.idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { items: { include: { modifiers: true } } },
      });
      if (existing) {
        return this.mapOrder(existing);
      }
    }

    const cartSummary = await this.cartService.getCart(identity);
    if (cartSummary.items.length === 0) {
      throw new BadRequestException('Cannot place an order with an empty cart');
    }

    if (input.orderType === 'DINE_IN' && !input.tableNumber) {
      throw new BadRequestException('Table number is required for dine-in orders');
    }
    if (input.orderType === 'DELIVERY' && !input.deliveryAddress) {
      throw new BadRequestException('Delivery address is required for delivery orders');
    }

    const cartRecord = await this.cartService.getOrCreateCart(identity);
    const userRecord = identity.userId
      ? await this.prisma.user.findUnique({
          where: { id: identity.userId },
          select: { fullName: true, phone: true },
        })
      : null;
    const initialStatus =
      input.paymentMethod === PaymentMethod.ONLINE_CARD
        ? OrderStatus.PENDING_PAYMENT
        : OrderStatus.NEW;

    const created = await this.prisma.$transaction(async (tx) => {
      const count = await tx.order.count();
      const orderNumber = `#${1042 + count}`;

      // Verify & decrement daily menu quantities if configured
      const todayStr = new Date().toISOString().slice(0, 10);
      const dailyMenu = await tx.dailyMenu.findFirst({
        where: { branchId: cartRecord.branchId, menuDate: todayStr, isActive: true },
      });

      if (dailyMenu) {
        for (const item of cartSummary.items) {
          const entry = await tx.dailyMenuItem.findUnique({
            where: {
              dailyMenuId_menuItemId: {
                dailyMenuId: dailyMenu.id,
                menuItemId: item.menuItemId,
              },
            },
          });
          if (entry && entry.remainingQty !== null) {
            if (entry.remainingQty < item.quantity || !entry.isAvailable) {
              throw new BadRequestException(`Insufficient daily stock for ${item.name}`);
            }
            await tx.dailyMenuItem.update({
              where: { id: entry.id },
              data: { remainingQty: entry.remainingQty - item.quantity },
            });
          }
        }
      }

      const order = await tx.order.create({
        data: {
          orderNumber,
          branchId: cartRecord.branchId,
          userId: identity.userId ?? null,
          sessionToken: cartSummary.sessionToken,
          orderType: input.orderType,
          channel: input.channel,
          status: initialStatus,
          paymentStatus: PaymentStatus.UNPAID,
          paymentMethod: input.paymentMethod,
          tableNumber: input.tableNumber ?? null,
          deliveryAddress: input.deliveryAddress ?? null,
          customerName: input.customerName ?? userRecord?.fullName ?? null,
          customerPhone: input.customerPhone ?? userRecord?.phone ?? null,
          customerNotes: input.customerNotes ?? null,
          currency: cartSummary.currency,
          subtotalMinor: cartSummary.subtotalMinor,
          discountMinor: cartSummary.discountMinor,
          taxMinor: cartSummary.taxMinor,
          serviceChargeMinor: cartSummary.serviceChargeMinor,
          totalMinor: cartSummary.totalMinor,
          idempotencyKey: input.idempotencyKey ?? null,
          items: {
            create: cartSummary.items.map((item) => ({
              menuItemId: item.menuItemId,
              itemNameSnapshot: item.name,
              quantity: item.quantity,
              unitPriceMinor: item.unitPriceMinor,
              lineTotalMinor: item.lineTotalMinor,
              specialInstructions: item.specialInstructions,
              modifiers: {
                create: item.modifiers.map((m) => ({
                  nameSnapshot: m.name,
                  priceMinorSnapshot: m.priceMinor,
                })),
              },
            })),
          },
          statusHistory: {
            create: [
              {
                status: initialStatus,
                note: `Order created via ${input.channel}`,
                changedBy: identity.userId ?? 'guest',
              },
            ],
          },
        },
        include: { items: { include: { modifiers: true } } },
      });

      // Clear cart after successful order creation
      await tx.cartItem.deleteMany({ where: { cartId: cartRecord.id } });
      await tx.cart.update({ where: { id: cartRecord.id }, data: { couponCode: null } });

      return order;
    });

    const dto = this.mapOrder(created);
    if (dto.status === OrderStatus.NEW) {
      this.kitchenGateway.emitOrderCreated(dto);
    }
    return dto;
  }

  async getOrderById(id: string): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({
      where: { OR: [{ id }, { orderNumber: id }] },
      include: { items: { include: { modifiers: true } } },
    });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }
    return this.mapOrder(order);
  }

  async listOrders(identity?: CartIdentity): Promise<OrderDto[]> {
    const where: Record<string, unknown> = {};
    if (identity?.userId) {
      where.userId = identity.userId;
    } else if (identity?.sessionToken) {
      where.sessionToken = identity.sessionToken;
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: { items: { include: { modifiers: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return orders.map((o) => this.mapOrder(o));
  }

  async updateStatus(id: string, input: UpdateOrderStatusInput, actorId?: string): Promise<OrderDto> {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status: input.status,
        statusHistory: {
          create: {
            status: input.status,
            note: input.reason ?? `Status updated to ${input.status}`,
            changedBy: actorId ?? 'staff',
          },
        },
      },
      include: { items: { include: { modifiers: true } } },
    });

    const dto = this.mapOrder(updated);
    this.kitchenGateway.emitOrderUpdated(dto);
    return dto;
  }
}
