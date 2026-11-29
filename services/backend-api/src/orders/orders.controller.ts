import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  CreateOrderSchema,
  UpdateOrderStatusSchema,
  type CreateOrderInput,
  type UpdateOrderStatusInput,
} from '@restaurant/validation';
import type { Request } from 'express';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@ApiHeader({ name: 'x-cart-session', required: false })
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  private extractIdentity(req: Request) {
    const user = (req as Request & { user?: { userId?: string } }).user;
    const sessionHeader = req.headers['x-cart-session'];
    return {
      userId: user?.userId,
      sessionToken: typeof sessionHeader === 'string' && sessionHeader.length > 0 ? sessionHeader : undefined,
    };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  createOrder(
    @Req() req: Request,
    @Body(new ZodValidationPipe(CreateOrderSchema)) body: CreateOrderInput,
  ) {
    return this.ordersService.createOrder(this.extractIdentity(req), body);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  listOrders(@Req() req: Request) {
    return this.ordersService.listOrders(this.extractIdentity(req));
  }

  @Get(':id')
  getOrder(@Param('id') id: string) {
    return this.ordersService.getOrderById(id);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER, UserRole.KITCHEN)
  updateStatus(
    @Param('id') id: string,
    @Req() req: Request,
    @Body(new ZodValidationPipe(UpdateOrderStatusSchema)) body: UpdateOrderStatusInput,
  ) {
    const user = (req as Request & { user?: { userId?: string } }).user;
    return this.ordersService.updateStatus(id, body, user?.userId);
  }
}
