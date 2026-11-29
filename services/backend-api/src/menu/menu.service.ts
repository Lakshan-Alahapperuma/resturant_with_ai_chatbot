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
}
