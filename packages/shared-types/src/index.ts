export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  CASHIER = 'CASHIER',
  KITCHEN = 'KITCHEN',
}

export enum OrderType {
  DINE_IN = 'DINE_IN',
  TAKEAWAY = 'TAKEAWAY',
  DELIVERY = 'DELIVERY',
}

export enum OrderChannel {
  WEB = 'WEB',
  MOBILE = 'MOBILE',
  AI_CHAT = 'AI_CHAT',
  QR_TABLE = 'QR_TABLE',
}

export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  NEW = 'NEW',
  PREPARING = 'PREPARING',
  READY = 'READY',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  REJECTED = 'REJECTED',
}

export enum PaymentStatus {
  UNPAID = 'UNPAID',
  PENDING = 'PENDING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}

export enum PaymentMethod {
  ONLINE_CARD = 'ONLINE_CARD',
  CASH = 'CASH',
  COUNTER = 'COUNTER',
}

export interface ModifierOptionDto {
  id: string;
  groupId: string;
  name: string;
  priceMinor: number;
  isAvailable: boolean;
}

export interface ModifierGroupDto {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: ModifierOptionDto[];
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  categoryName: string;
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
  dailyRemainingQty: number | null;
  modifierGroups: ModifierGroupDto[];
}

export interface CartItemModifierDto {
  modifierOptionId: string;
  name: string;
  priceMinor: number;
}

export interface CartItemDto {
  id: string;
  menuItemId: string;
  name: string;
  imageUrl: string | null;
  quantity: number;
  unitPriceMinor: number;
  modifiersTotalMinor: number;
  lineTotalMinor: number;
  specialInstructions: string | null;
  modifiers: CartItemModifierDto[];
}

export interface CartSummaryDto {
  id: string;
  sessionToken: string | null;
  currency: string;
  items: CartItemDto[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  totalMinor: number;
  couponCode: string | null;
}

export interface OrderItemDto {
  id: string;
  menuItemId: string;
  itemNameSnapshot: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  specialInstructions: string | null;
  modifiers: { nameSnapshot: string; priceMinorSnapshot: number }[];
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  channel: OrderChannel;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  tableNumber: string | null;
  deliveryAddress: string | null;
  customerNotes: string | null;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  totalMinor: number;
  items: OrderItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AiStructuredCard {
  type: 'menu_item' | 'cart_summary' | 'order_confirmation' | 'order_status';
  title: string;
  subtitle?: string;
  priceMinor?: number;
  imageUrl?: string | null;
  menuItemId?: string;
  payload?: Record<string, unknown>;
}

export interface AiChatResponseDto {
  conversationId: string;
  reply: string;
  cards: AiStructuredCard[];
  cart: CartSummaryDto | null;
  requiresConfirmation: boolean;
  requiresAuth?: boolean;
  suggestedActions: string[];
  toolCallsExecuted: string[];
}

export interface DashboardStatsDto {
  todayRevenueMinor: number;
  totalRevenueMinor?: number;
  todayOrderCount: number;
  totalOrderCount?: number;
  registeredCustomerCount?: number;
  activeKitchenOrders: number;
  lowStockCount: number;
  aiOrdersToday: number;
  ordersByStatus: Record<string, number>;
  topItems: { name: string; quantity: number; revenueMinor: number }[];
}

export interface AdminCustomerOrderDto {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  channel: OrderChannel;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalMinor: number;
  currency: string;
  createdAt: string;
  items: {
    id: string;
    itemNameSnapshot: string;
    quantity: number;
    lineTotalMinor: number;
    specialInstructions: string | null;
    modifiers: { nameSnapshot: string; priceMinorSnapshot: number }[];
  }[];
}

export interface AdminCustomerDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  dietaryPrefs: string[];
  isActive: boolean;
  createdAt: string;
  orderCount: number;
  totalSpentMinor: number;
  orders: AdminCustomerOrderDto[];
}

export interface AdminOrderDto extends OrderDto {
  customerName?: string | null;
  customerPhone?: string | null;
  user?: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  } | null;
}

export interface AdminAiConversationDto {
  id: string;
  createdAt: string;
  updatedAt: string;
  user?: { fullName: string; email: string } | null;
  messages: { id: string; role: string; content: string; createdAt: string }[];
  toolCalls: { id: string; toolName: string; success: boolean; createdAt: string }[];
}

export function formatCurrencyMinor(minorUnits: number, currency = 'LKR'): string {
  const major = minorUnits / 100;
  return `${currency} ${major.toLocaleString('en-LK', {
    minimumFractionDigits: minorUnits % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
