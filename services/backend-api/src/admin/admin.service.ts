import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderChannel, OrderStatus, PaymentStatus, UserRole } from '@prisma/client';
import type { DashboardStatsDto } from '@restaurant/shared-types';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardStats(): Promise<DashboardStatsDto> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [todayOrders, allOrders, registeredCustomerCount, activeKitchenOrders, ingredients, orderItems] =
      await Promise.all([
        this.prisma.order.findMany({
          where: { createdAt: { gte: startOfDay } },
        }),
        this.prisma.order.findMany({
          select: { totalMinor: true, status: true },
        }),
        this.prisma.user.count({
          where: { role: UserRole.CUSTOMER },
        }),
        this.prisma.order.count({
          where: { status: { in: [OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.READY] } },
        }),
        this.prisma.ingredient.findMany(),
        this.prisma.orderItem.findMany({
          take: 100,
          orderBy: { order: { createdAt: 'desc' } },
        }),
      ]);

    const todayRevenueMinor = todayOrders
      .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED)
      .reduce((sum, o) => sum + o.totalMinor, 0);

    const totalRevenueMinor = allOrders
      .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED)
      .reduce((sum, o) => sum + o.totalMinor, 0);

    const aiOrdersToday = todayOrders.filter((o) => o.channel === OrderChannel.AI_CHAT).length;
    const lowStockCount = ingredients.filter((i) => i.stockQty <= i.reorderLevel).length;

    const ordersByStatus: Record<string, number> = {};
    for (const o of todayOrders) {
      ordersByStatus[o.status] = (ordersByStatus[o.status] ?? 0) + 1;
    }

    const itemMap = new Map<string, { name: string; quantity: number; revenueMinor: number }>();
    for (const item of orderItems) {
      const existing = itemMap.get(item.itemNameSnapshot) ?? {
        name: item.itemNameSnapshot,
        quantity: 0,
        revenueMinor: 0,
      };
      existing.quantity += item.quantity;
      existing.revenueMinor += item.lineTotalMinor;
      itemMap.set(item.itemNameSnapshot, existing);
    }

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.revenueMinor - a.revenueMinor)
      .slice(0, 5);

    return {
      todayRevenueMinor,
      totalRevenueMinor,
      todayOrderCount: todayOrders.length,
      totalOrderCount: allOrders.length,
      registeredCustomerCount,
      activeKitchenOrders,
      lowStockCount,
      aiOrdersToday,
      ordersByStatus,
      topItems,
    };
  }

  async listCustomers() {
    const customers = await this.prisma.user.findMany({
      where: { role: UserRole.CUSTOMER },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        dietaryPrefs: true,
        isActive: true,
        createdAt: true,
        orders: {
          orderBy: { createdAt: 'desc' },
          include: {
            items: {
              include: { modifiers: true },
            },
          },
        },
      },
    });

    return customers.map((customer) => {
      const totalSpentMinor = customer.orders
        .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED)
        .reduce((sum, o) => sum + o.totalMinor, 0);

      return {
        ...customer,
        createdAt: customer.createdAt.toISOString(),
        orderCount: customer.orders.length,
        totalSpentMinor,
        orders: customer.orders.map((o) => ({
          ...o,
          createdAt: o.createdAt.toISOString(),
        })),
      };
    });
  }

  async listAllMenuItems() {
    const items = await this.prisma.menuItem.findMany({
      include: {
        category: { select: { name: true } },
        modifierLinks: {
          orderBy: { sortOrder: 'asc' },
          include: { modifierGroup: { include: { options: true } } },
        },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    });

    return items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      name: item.name,
      slug: item.slug,
      description: item.description,
      priceMinor: item.priceMinor,
      currency: item.currency,
      imageUrl: item.imageUrl,
      dietaryTags: item.dietaryTags,
      allergens: item.allergens,
      spiceLevel: item.spiceLevel,
      prepTimeMinutes: item.prepTimeMinutes,
      isAvailable: item.isAvailable,
      dailyRemainingQty: null,
      modifierGroups: item.modifierLinks.map((link) => ({
        id: link.modifierGroup.id,
        name: link.modifierGroup.name,
        isRequired: link.modifierGroup.isRequired,
        minSelect: link.modifierGroup.minSelect,
        maxSelect: link.modifierGroup.maxSelect,
        options: link.modifierGroup.options,
      })),
    }));
  }

  async createMenuItem(body: {
    name: string;
    categoryId: string;
    description: string;
    priceMinor: number;
    imageUrl?: string;
    dietaryTags?: string[];
  }) {
    const restaurant = await this.prisma.restaurant.findFirst();
    if (!restaurant) throw new NotFoundException('Restaurant not found');

    const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    return this.prisma.menuItem.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: body.categoryId,
        name: body.name,
        slug,
        description: body.description,
        priceMinor: body.priceMinor,
        imageUrl: body.imageUrl ?? null,
        dietaryTags: body.dietaryTags ?? [],
      },
    });
  }

  async updateMenuItem(
    id: string,
    body: { isAvailable?: boolean; priceMinor?: number; imageUrl?: string | null },
  ) {
    const existing = await this.prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Menu item ${id} not found`);

    return this.prisma.menuItem.update({
      where: { id },
      data: {
        isAvailable: body.isAvailable !== undefined ? body.isAvailable : existing.isAvailable,
        priceMinor: body.priceMinor !== undefined ? body.priceMinor : existing.priceMinor,
        imageUrl: body.imageUrl !== undefined ? body.imageUrl : existing.imageUrl,
      },
    });
  }

  saveMenuImage(base64Data: string, mimeType: string, publicOrigin: string) {
    const allowedExts: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const ext = allowedExts[mimeType.toLowerCase()];
    if (!ext) {
      throw new BadRequestException('Unsupported image format. Please upload JPG, PNG, WEBP, or GIF.');
    }

    const stripped = base64Data.includes(',') ? base64Data.split(',', 2)[1] : base64Data;
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Image must be non-empty and under 5 MB.');
    }

    const menuDir = join(process.cwd(), 'uploads', 'menu');
    mkdirSync(menuDir, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    writeFileSync(join(menuDir, filename), buffer);

    const origin = (process.env.PUBLIC_BACKEND_URL || '').replace(/\/$/, '');
    return {
      imageUrl: origin ? `${origin}/uploads/menu/${filename}` : `/uploads/menu/${filename}`,
    };
  }

  async configureTodayMenu(menuItemIds: string[]) {
    const branch = await this.prisma.branch.findFirst({ where: { isActive: true } });
    if (!branch) throw new NotFoundException('Active branch not found');

    const todayStr = new Date().toISOString().slice(0, 10);
    const dailyMenu = await this.prisma.dailyMenu.upsert({
      where: { branchId_menuDate: { branchId: branch.id, menuDate: todayStr } },
      update: { isActive: true },
      create: { branchId: branch.id, menuDate: todayStr, isActive: true },
    });

    await this.prisma.dailyMenuItem.deleteMany({ where: { dailyMenuId: dailyMenu.id } });
    if (menuItemIds.length > 0) {
      await this.prisma.dailyMenuItem.createMany({
        data: menuItemIds.map((menuItemId) => ({
          dailyMenuId: dailyMenu.id,
          menuItemId,
          isAvailable: true,
          remainingQty: 50,
        })),
      });
    }

    return { date: todayStr, count: menuItemIds.length };
  }

  async listOrders() {
    const orders = await this.prisma.order.findMany({
      include: {
        items: { include: { modifiers: true } },
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return orders.map((o) => ({
      ...o,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    }));
  }

  async updateOrderPaymentStatus(id: string, paymentStatus: PaymentStatus) {
    const existing = await this.prisma.order.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Order ${id} not found`);

    const updated = await this.prisma.order.update({
      where: { id },
      data: { paymentStatus },
      include: {
        items: { include: { modifiers: true } },
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    });
    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  listCategories() {
    return this.prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  listInventory() {
    return this.prisma.ingredient.findMany({ orderBy: { name: 'asc' } });
  }

  async restockInventory(id: string, deltaQty: number, reason: string) {
    const ingredient = await this.prisma.ingredient.findUnique({ where: { id } });
    if (!ingredient) throw new NotFoundException(`Ingredient ${id} not found`);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ingredient.update({
        where: { id },
        data: { stockQty: Math.max(0, ingredient.stockQty + deltaQty) },
      });
      await tx.stockMovement.create({
        data: {
          ingredientId: id,
          deltaQty,
          reason,
        },
      });
      return updated;
    });
  }

  listTables() {
    return this.prisma.restaurantTable.findMany({ orderBy: { tableNumber: 'asc' } });
  }

  listAiConversations() {
    return this.prisma.conversation.findMany({
      include: {
        user: { select: { fullName: true, email: true } },
        messages: { orderBy: { createdAt: 'asc' } },
        toolCalls: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    });
  }
}
