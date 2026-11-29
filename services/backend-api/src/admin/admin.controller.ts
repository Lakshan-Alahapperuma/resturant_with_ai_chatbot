import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentStatus, UserRole } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminService } from './admin.service';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.MANAGER)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('customers')
  listCustomers() {
    return this.adminService.listCustomers();
  }

  @Get('orders')
  listOrders() {
    return this.adminService.listOrders();
  }

  @Patch('orders/:id/payment-status')
  updateOrderPaymentStatus(
    @Param('id') id: string,
    @Body() body: { paymentStatus: PaymentStatus },
  ) {
    return this.adminService.updateOrderPaymentStatus(id, body.paymentStatus);
  }

  @Get('categories')
  listCategories() {
    return this.adminService.listCategories();
  }

  @Get('menu/items')
  listAllMenuItems() {
    return this.adminService.listAllMenuItems();
  }

  @Post('menu/items')
  createMenuItem(
    @Body()
    body: {
      name: string;
      categoryId: string;
      description: string;
      priceMinor: number;
      imageUrl?: string;
      dietaryTags?: string[];
    },
  ) {
    return this.adminService.createMenuItem(body);
  }

  @Patch('menu/items/:id')
  updateMenuItem(
    @Param('id') id: string,
    @Body() body: { isAvailable?: boolean; priceMinor?: number; imageUrl?: string | null },
  ) {
    return this.adminService.updateMenuItem(id, body);
  }

  @Post('upload-image')
  uploadMenuImage(
    @Req() req: Request,
    @Body() body: { mimeType: string; base64Data: string },
  ) {
    const host = req.get('host') ?? 'localhost:4000';
    const publicOrigin = `${req.protocol}://${host}`;
    return this.adminService.saveMenuImage(body.base64Data ?? '', body.mimeType ?? '', publicOrigin);
  }

  @Put('menu/today')
  configureTodayMenu(@Body() body: { menuItemIds: string[] }) {
    return this.adminService.configureTodayMenu(body.menuItemIds ?? []);
  }

  @Get('inventory')
  listInventory() {
    return this.adminService.listInventory();
  }

  @Patch('inventory/:id')
  restockInventory(
    @Param('id') id: string,
    @Body() body: { deltaQty: number; reason?: string },
  ) {
    return this.adminService.restockInventory(id, Number(body.deltaQty ?? 0), body.reason ?? 'Admin restock');
  }

  @Get('tables')
  listTables() {
    return this.adminService.listTables();
  }

  @Get('reports')
  getReports() {
    return this.adminService.getDashboardStats();
  }

  @Get('ai/logs')
  getAiLogs() {
    return this.adminService.listAiConversations();
  }
}
