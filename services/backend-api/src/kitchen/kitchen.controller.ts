import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Kitchen Display System')
@Controller('kitchen')
export class KitchenController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('orders')
  async getActiveKitchenOrders() {
    const orders = await this.prisma.order.findMany({
      where: {
        status: {
          in: [OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.READY],
        },
      },
      include: {
        items: { include: { modifiers: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return orders.map((o) => ({
      ...o,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    }));
  }
}
