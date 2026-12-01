import { Injectable, NotFoundException } from '@nestjs/common';
import type { MenuItemDto } from '@restaurant/shared-types';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  private mapMenuItem(
    item: {
      id: string;
      categoryId: string;
      name: string;
      slug: string;
      description: string;
      priceMinor: number;
      currency: string;
      imageUrl: string | null;
      dietaryTags: string[];
      allergens: string[];
      spiceLevel: number;
      prepTimeMinutes: number;
      isAvailable: boolean;
      category: { name: string };
      modifierLinks: {
        modifierGroup: {
          id: string;
          name: string;
          isRequired: boolean;
          minSelect: number;
          maxSelect: number;
          options: { id: string; groupId: string; name: string; priceMinor: number; isAvailable: boolean }[];
        };
      }[];
    },
    dailyRemainingQty: number | null = null,
  ): MenuItemDto {
    return {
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
      dailyRemainingQty,
      modifierGroups: item.modifierLinks.map((link) => ({
        id: link.modifierGroup.id,
        name: link.modifierGroup.name,
        isRequired: link.modifierGroup.isRequired,
        minSelect: link.modifierGroup.minSelect,
        maxSelect: link.modifierGroup.maxSelect,
        options: link.modifierGroup.options,
      })),
    };
  }

  private readonly itemInclude = {
    category: { select: { name: true, slug: true } },
    modifierLinks: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
        modifierGroup: {
          include: {
            options: true,
          },
        },
      },
    },
  };

  private lastAiWarmupAt = 0;

  private triggerAiWarmup() {
    const now = Date.now();
    if (now - this.lastAiWarmupAt < 5 * 60 * 1000) return;
    this.lastAiWarmupAt = now;
    const aiUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';
    fetch(`${aiUrl}/health`, { signal: AbortSignal.timeout(15000) }).catch(() => undefined);
  }

  async getTodayMenu() {
    this.triggerAiWarmup();
    const todayStr = new Date().toISOString().slice(0, 10);
    const daily = await this.prisma.dailyMenu.findFirst({
      where: { menuDate: todayStr, isActive: true },
      include: {
        items: {
          where: { isAvailable: true },
          include: {
            menuItem: {
              include: this.itemInclude,
            },
          },
        },
      },
    });

    if (daily && daily.items.length > 0) {
      return {
        date: todayStr,
        items: daily.items
          .filter((entry) => entry.menuItem.isAvailable)
          .map((entry) => this.mapMenuItem(entry.menuItem, entry.remainingQty)),
      };
    }

    const fallbackItems = await this.prisma.menuItem.findMany({
      where: { isAvailable: true },
      include: this.itemInclude,
      orderBy: { name: 'asc' },
    });

    return {
      date: todayStr,
      items: fallbackItems.map((item) => this.mapMenuItem(item, null)),
    };
  }

  async listItems(filters: { category?: string; search?: string; dietary?: string }) {
    const where: Record<string, unknown> = { isAvailable: true };

    if (filters.category) {
      where.category = { slug: filters.category };
    }
    if (filters.dietary) {
      where.dietaryTags = { has: filters.dietary.toLowerCase() };
    }
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.menuItem.findMany({
      where,
      include: this.itemInclude,
      orderBy: [{ isFeatured: 'desc' }, { name: 'asc' }],
    });

    return items.map((item) => this.mapMenuItem(item, null));
  }

  async getItemById(id: string) {
    const item = await this.prisma.menuItem.findUnique({
      where: { id },
      include: this.itemInclude,
    });
    if (!item) {
      throw new NotFoundException(`Menu item ${id} not found`);
    }
    return this.mapMenuItem(item, null);
  }

  async getItemModifiers(id: string) {
    const item = await this.getItemById(id);
    return item.modifierGroups;
  }

  /**
   * Returns available menu items ranked by verified order volume and featured status.
   */
  async getPopularDishes(limit = 5) {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 5, 1), 10);
    const [salesRows, items] = await Promise.all([
      this.prisma.orderItem.groupBy({
        by: ['menuItemId'],
        where: {
          order: {
            status: { not: 'CANCELLED' },
          },
        },
        _sum: { quantity: true },
      }),
      this.prisma.menuItem.findMany({
        where: { isAvailable: true },
        include: this.itemInclude,
      }),
    ]);

    const salesByItem = new Map<string, number>();
    for (const row of salesRows) {
      salesByItem.set(row.menuItemId, row._sum.quantity ?? 0);
    }

    const ranked = items
      .map((item) => ({
        dto: this.mapMenuItem(item, null),
        orderCount: salesByItem.get(item.id) ?? 0,
        isFeatured: item.isFeatured,
      }))
      .sort((a, b) => {
        if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return a.dto.name.localeCompare(b.dto.name);
      })
      .slice(0, safeLimit);

    return ranked.map((entry, idx) => ({
      ...entry.dto,
      popularityRank: idx + 1,
      orderCount: entry.orderCount,
      isFeatured: entry.isFeatured,
    }));
  }

  /**
   * Returns active coupons and promotions from the database for verified AI recommendations.
   */
  async getActivePromotions() {
    const [coupons, promotions] = await Promise.all([
      this.prisma.coupon.findMany({
        where: { isActive: true },
        orderBy: { discountPct: 'desc' },
      }),
      this.prisma.promotion.findMany({
        where: { isActive: true },
      }),
    ]);

    return {
      coupons: coupons.map((c) => ({
        code: c.code,
        discountPct: c.discountPct,
        minOrderMinor: c.minOrderMinor,
      })),
      promotions: promotions.map((p) => ({
        title: p.title,
        description: p.description,
        discountPct: p.discountPct,
      })),
    };
  }

  /**
   * Suggests verified complementary items (prioritizing Beverages for main dishes).
   */
  async getMealPairings(menuItemId: string) {
    const target = await this.prisma.menuItem.findUnique({
      where: { id: menuItemId },
      include: { category: { select: { slug: true } } },
    });
    if (!target) {
      throw new NotFoundException(`Menu item ${menuItemId} not found`);
    }

    const candidates = await this.prisma.menuItem.findMany({
      where: {
        isAvailable: true,
        id: { not: menuItemId },
      },
      include: this.itemInclude,
      orderBy: [{ isFeatured: 'desc' }, { priceMinor: 'asc' }],
    });

    const isBeverageTarget = target.category.slug === 'beverages';
    const sorted = candidates.sort((a, b) => {
      const aIsDrink = a.category.slug === 'beverages' ? 1 : 0;
      const bIsDrink = b.category.slug === 'beverages' ? 1 : 0;
      if (!isBeverageTarget && aIsDrink !== bIsDrink) {
        return bIsDrink - aIsDrink;
      }
      if (isBeverageTarget && aIsDrink !== bIsDrink) {
        return aIsDrink - bIsDrink;
      }
      return a.priceMinor - b.priceMinor;
    });

    return sorted.slice(0, 3).map((item) => this.mapMenuItem(item, null));
  }
}
