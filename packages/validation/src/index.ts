import { z } from 'zod';
import { OrderChannel, OrderStatus, OrderType, PaymentMethod } from '@restaurant/shared-types';

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(7).max(20).optional(),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const AddCartItemSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
  modifierOptionIds: z.array(z.string()).default([]),
  specialInstructions: z.string().max(300).nullish(),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(50).optional(),
  modifierOptionIds: z.array(z.string()).optional(),
  specialInstructions: z.string().max(300).nullish(),
});

export const CreateOrderSchema = z.object({
  orderType: z.nativeEnum(OrderType).default(OrderType.TAKEAWAY),
  channel: z.nativeEnum(OrderChannel).default(OrderChannel.WEB),
  paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  tableNumber: z.string().max(20).nullish(),
  deliveryAddress: z.string().max(400).nullish(),
  customerNotes: z.string().max(500).nullish(),
  customerName: z.string().max(100).nullish(),
  customerPhone: z.string().max(25).nullish(),
  idempotencyKey: z.string().min(8).max(128).nullish(),
});

export const UpdateOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
  reason: z.string().max(250).optional(),
});

export const AiChatRequestSchema = z.object({
  message: z.string().min(1).max(1500),
  conversationId: z.string().optional(),
  orderType: z.nativeEnum(OrderType).optional(),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type AddCartItemInput = z.infer<typeof AddCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemSchema>;
export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusSchema>;
export type AiChatRequestInput = z.infer<typeof AiChatRequestSchema>;
