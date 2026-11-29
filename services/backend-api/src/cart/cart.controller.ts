import { Body, Controller, Delete, Get, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  AddCartItemSchema,
  UpdateCartItemSchema,
  type AddCartItemInput,
  type UpdateCartItemInput,
} from '@restaurant/validation';
import type { Request, Response } from 'express';
import { OptionalJwtAuthGuard } from '../auth/jwt.strategy';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CartService, type CartIdentity } from './cart.service';

@ApiTags('Cart')
@ApiHeader({ name: 'x-cart-session', required: false })
@ApiBearerAuth()
@UseGuards(OptionalJwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  private extractIdentity(req: Request): CartIdentity {
    const user = (req as Request & { user?: { userId?: string } }).user;
    const sessionHeader = req.headers['x-cart-session'];
    return {
      userId: user?.userId,
      sessionToken: typeof sessionHeader === 'string' && sessionHeader.length > 0 ? sessionHeader : undefined,
    };
  }

  @Get()
  async getCart(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const summary = await this.cartService.getCart(this.extractIdentity(req));
    if (summary.sessionToken) {
      res.setHeader('x-cart-session', summary.sessionToken);
    }
    return summary;
  }

  @Post('items')
  async addItem(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe(AddCartItemSchema)) body: AddCartItemInput,
  ) {
    const summary = await this.cartService.addItem(this.extractIdentity(req), body);
    if (summary.sessionToken) {
      res.setHeader('x-cart-session', summary.sessionToken);
    }
    return summary;
  }

  @Patch('items/:id')
  async updateItem(
    @Req() req: Request,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateCartItemSchema)) body: UpdateCartItemInput,
  ) {
    return this.cartService.updateItem(this.extractIdentity(req), id, body);
  }

  @Delete('items/:id')
  async removeItem(@Req() req: Request, @Param('id') id: string) {
    return this.cartService.removeItem(this.extractIdentity(req), id);
  }

  @Post('coupon')
  async applyCoupon(@Req() req: Request, @Body() body: { code: string }) {
    return this.cartService.applyCoupon(this.extractIdentity(req), body.code ?? '');
  }
}
