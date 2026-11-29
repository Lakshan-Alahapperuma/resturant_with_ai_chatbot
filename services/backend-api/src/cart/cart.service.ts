import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CartSummaryDto } from '@restaurant/shared-types';
import type { AddCartItemInput, UpdateCartItemInput } from '@restaurant/validation';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { calculateCartTotals } from './cart-pricing';

export interface CartIdentity {
  userId?: string;
  sessionToken?: string;
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly cartInclude = {
    branch: { include: { restaurant: true } },
    items: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        menuItem: true,
        modifiers: { include: { modifierOption: true } },
      },
    },
  };

  async getOrCreateCart(identity: CartIdentity) {
    const userCart = identity.userId
      ? await this.prisma.cart.findFirst({
          where: { userId: identity.userId },
          include: this.cartInclude,
        })
      : null;

    const sessionCart = identity.sessionToken
      ? await this.prisma.cart.findUnique({
          where: { sessionToken: identity.sessionToken },
          include: this.cartInclude,
        })
      : null;

    // Merge guest/AI session cart items into the authenticated user's cart
    if (
      identity.userId &&
      userCart &&
      sessionCart &&
      userCart.id !== sessionCart.id &&
      (!sessionCart.userId || sessionCart.userId === identity.userId)
    ) {
      await this.prisma.$transaction(async (tx) => {
        if (sessionCart.items.length > 0) {
          await tx.cartItem.updateMany({
            where: { cartId: sessionCart.id },
            data: { cartId: userCart.id },
          });
        }
        if (!userCart.couponCode && sessionCart.couponCode) {
          await tx.cart.update({
            where: { id: userCart.id },
            data: { couponCode: sessionCart.couponCode },
          });
        }
        await tx.cart.delete({ where: { id: sessionCart.id } });
      });

      const merged = await this.prisma.cart.findUnique({
        where: { id: userCart.id },
        include: this.cartInclude,
      });
      if (merged) return merged;
    }

    if (userCart) return userCart;

    if (sessionCart && (!sessionCart.userId || sessionCart.userId === identity.userId)) {
      if (identity.userId && !sessionCart.userId) {
        return this.prisma.cart.update({
          where: { id: sessionCart.id },
          data: { userId: identity.userId },
          include: this.cartInclude,
        });
      }
      return sessionCart;
    }

    const branch = await this.prisma.branch.findFirst({ where: { isActive: true } });
    if (!branch) {
      throw new NotFoundException('No active restaurant branch configured');
    }

    const sessionToken = identity.sessionToken ?? randomUUID();
    return this.prisma.cart.create({
      data: {
        branchId: branch.id,
        userId: identity.userId ?? null,
        sessionToken,
      },
      include: this.cartInclude,
    });
  }

  async formatCartSummary(cartId: string): Promise<CartSummaryDto> {
    const cart = await this.prisma.cart.findUnique({
      where: { id: cartId },
      include: this.cartInclude,
    });
    if (!cart) {
      throw new NotFoundException('Cart not found');
    }

    const items = cart.items.map((item) => {
      const modifiers = item.modifiers.map((m) => ({
        modifierOptionId: m.modifierOptionId,
        name: m.modifierOption.name,
        priceMinor: m.modifierOption.priceMinor,
      }));
      const modifiersTotalMinor = modifiers.reduce((s, m) => s + m.priceMinor, 0);
      const unitPriceMinor = item.menuItem.priceMinor;
      const lineTotalMinor = (unitPriceMinor + modifiersTotalMinor) * item.quantity;

      return {
        id: item.id,
        menuItemId: item.menuItemId,
        name: item.menuItem.name,
        imageUrl: item.menuItem.imageUrl,
        quantity: item.quantity,
        unitPriceMinor,
        modifiersTotalMinor,
        lineTotalMinor,
        specialInstructions: item.specialInstructions,
        modifiers,
      };
    });

    let couponDiscountPct = 0;
    let couponMinOrder = 0;
    if (cart.couponCode) {
      const coupon = await this.prisma.coupon.findUnique({ where: { code: cart.couponCode } });
      if (coupon?.isActive) {
        couponDiscountPct = coupon.discountPct;
        couponMinOrder = coupon.minOrderMinor;
      }
    }

    const totals = calculateCartTotals(items, {
      discountPct: couponDiscountPct,
      minOrderForDiscountMinor: couponMinOrder,
      taxRateBps: cart.branch.restaurant.taxRateBps,
      serviceBps: cart.branch.restaurant.serviceBps,
    });

    return {
      id: cart.id,
      sessionToken: cart.sessionToken,
      currency: cart.branch.restaurant.currency,
      items,
      couponCode: cart.couponCode,
      ...totals,
    };
  }

  async getCart(identity: CartIdentity): Promise<CartSummaryDto> {
    const cart = await this.getOrCreateCart(identity);
    return this.formatCartSummary(cart.id);
  }

  private async validateModifiers(menuItemId: string, modifierOptionIds: string[]) {
    const item = await this.prisma.menuItem.findUnique({
      where: { id: menuItemId },
      include: {
        modifierLinks: {
          include: {
            modifierGroup: { include: { options: true } },
          },
        },
      },
    });
    if (!item || !item.isAvailable) {
      throw new BadRequestException('Selected menu item is currently unavailable');
    }

    const selectedSet = new Set(modifierOptionIds);
    const validOptionIds = new Set<string>();

    for (const link of item.modifierLinks) {
      const group = link.modifierGroup;
      const groupOptionIds = new Set(group.options.filter((o) => o.isAvailable).map((o) => o.id));
      for (const id of groupOptionIds) validOptionIds.add(id);

      const selectedInGroup = modifierOptionIds.filter((id) => groupOptionIds.has(id)).length;
      if (group.isRequired && selectedInGroup < Math.max(1, group.minSelect)) {
        throw new BadRequestException(`Modifier group "${group.name}" requires at least ${Math.max(1, group.minSelect)} selection(s)`);
      }
      if (selectedInGroup > group.maxSelect) {
        throw new BadRequestException(`Modifier group "${group.name}" allows at most ${group.maxSelect} selection(s)`);
      }
    }

    for (const optId of selectedSet) {
      if (!validOptionIds.has(optId)) {
        throw new BadRequestException(`Modifier option ${optId} is invalid or unavailable for this item`);
      }
    }
  }

  async addItem(identity: CartIdentity, input: AddCartItemInput): Promise<CartSummaryDto> {
    const cart = await this.getOrCreateCart(identity);
    await this.validateModifiers(input.menuItemId, input.modifierOptionIds);

    await this.prisma.cartItem.create({
      data: {
        cartId: cart.id,
        menuItemId: input.menuItemId,
        quantity: input.quantity,
        specialInstructions: input.specialInstructions,
        modifiers: {
          create: input.modifierOptionIds.map((modifierOptionId) => ({ modifierOptionId })),
        },
      },
    });

    return this.formatCartSummary(cart.id);
  }

  async updateItem(identity: CartIdentity, itemId: string, input: UpdateCartItemInput): Promise<CartSummaryDto> {
    const cart = await this.getOrCreateCart(identity);
    const existing = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cartId: cart.id },
    });
    if (!existing) {
      throw new NotFoundException('Cart item not found');
    }

    if (input.modifierOptionIds) {
      await this.validateModifiers(existing.menuItemId, input.modifierOptionIds);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.update({
        where: { id: itemId },
        data: {
          quantity: input.quantity ?? existing.quantity,
          specialInstructions:
            input.specialInstructions !== undefined ? input.specialInstructions : existing.specialInstructions,
        },
      });

      if (input.modifierOptionIds) {
        await tx.cartItemModifier.deleteMany({ where: { cartItemId: itemId } });
        if (input.modifierOptionIds.length > 0) {
          await tx.cartItemModifier.createMany({
            data: input.modifierOptionIds.map((modifierOptionId) => ({
              cartItemId: itemId,
              modifierOptionId,
            })),
          });
        }
      }
    });

    return this.formatCartSummary(cart.id);
  }

  async removeItem(identity: CartIdentity, itemId: string): Promise<CartSummaryDto> {
    const cart = await this.getOrCreateCart(identity);
    const existing = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cartId: cart.id },
    });
    if (!existing) {
      throw new NotFoundException('Cart item not found');
    }
    await this.prisma.cartItem.delete({ where: { id: itemId } });
    return this.formatCartSummary(cart.id);
  }

  async applyCoupon(identity: CartIdentity, code: string): Promise<CartSummaryDto> {
    const cart = await this.getOrCreateCart(identity);
    const coupon = await this.prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestException('Invalid or expired coupon code');
    }
    await this.prisma.cart.update({
      where: { id: cart.id },
      data: { couponCode: coupon.code },
    });
    return this.formatCartSummary(cart.id);
  }
}
