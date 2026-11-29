import type {
  AdminAiConversationDto,
  AdminCustomerDto,
  AdminOrderDto,
  AiChatResponseDto,
  CartSummaryDto,
  DashboardStatsDto,
  MenuItemDto,
  OrderDto,
  OrderStatus,
  PaymentStatus,
} from '@restaurant/shared-types';

export interface ApiClientConfig {
  baseUrl: string | (() => string);
  getToken?: () => string | null;
  getCartSession?: () => string | null;
  setCartSession?: (token: string) => void;
}

function isLocalOriginUrl(url?: string): boolean {
  if (!url) return true;
  return url.includes('localhost') || url.includes('127.0.0.1');
}

export function resolveApiBaseUrl(configuredUrl?: string): string {
  if (configuredUrl && !isLocalOriginUrl(configuredUrl)) {
    return configuredUrl.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      return '/api/v1';
    }
  }
  return configuredUrl ?? 'http://localhost:4000/api/v1';
}

export function resolveWsBaseUrl(configuredUrl?: string): string {
  if (configuredUrl && !isLocalOriginUrl(configuredUrl)) {
    return configuredUrl.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      return '';
    }
  }
  return configuredUrl ?? 'http://localhost:4000';
}

export class RestaurantApiClient {
  constructor(private readonly config: ApiClientConfig) {}

  private getBaseUrl(): string {
    return typeof this.config.baseUrl === 'function' ? this.config.baseUrl() : this.config.baseUrl;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };

    const token = this.config.getToken?.();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const cartSession = this.config.getCartSession?.();
    if (cartSession) {
      headers['x-cart-session'] = cartSession;
    }

    const response = await fetch(`${this.getBaseUrl()}${path}`, {
      ...init,
      headers,
    });

    const returnedSession = response.headers.get('x-cart-session');
    if (returnedSession && this.config.setCartSession) {
      this.config.setCartSession(returnedSession);
    }

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const message =
        typeof errBody.message === 'string'
          ? errBody.message
          : Array.isArray(errBody.message)
            ? errBody.message.join(', ')
            : `Request failed with status ${response.status}`;
      throw new Error(message);
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return response.json() as Promise<T>;
  }

  // Auth
  register(body: { email: string; password: string; fullName: string; phone?: string }) {
    return this.request<{ accessToken: string; refreshToken: string; user: Record<string, unknown> }>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  login(body: { email: string; password: string }) {
    return this.request<{ accessToken: string; refreshToken: string; user: Record<string, unknown> }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  // Menu
  getTodayMenu() {
    return this.request<{ date: string; items: MenuItemDto[] }>('/menu/today');
  }

  getMenuItems(params?: { category?: string; search?: string; dietary?: string }) {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    if (params?.dietary) qs.set('dietary', params.dietary);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<MenuItemDto[]>(`/menu/items${suffix}`);
  }

  getMenuItem(id: string) {
    return this.request<MenuItemDto>(`/menu/items/${id}`);
  }

  // Cart
  getCart() {
    return this.request<CartSummaryDto>('/cart');
  }

  addToCart(body: {
    menuItemId: string;
    quantity: number;
    modifierOptionIds?: string[];
    specialInstructions?: string;
  }) {
    return this.request<CartSummaryDto>('/cart/items', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateCartItem(
    itemId: string,
    body: { quantity?: number; modifierOptionIds?: string[]; specialInstructions?: string | null },
  ) {
    return this.request<CartSummaryDto>(`/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  removeCartItem(itemId: string) {
    return this.request<CartSummaryDto>(`/cart/items/${itemId}`, { method: 'DELETE' });
  }

  applyCoupon(code: string) {
    return this.request<CartSummaryDto>('/cart/coupon', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  }

  // Orders & Payments
  createOrder(body: Record<string, unknown>) {
    return this.request<OrderDto>('/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  getOrder(id: string) {
    return this.request<OrderDto>(`/orders/${id}`);
  }

  listOrders() {
    return this.request<OrderDto[]>('/orders');
  }

  updateOrderStatus(id: string, status: OrderStatus, reason?: string) {
    return this.request<OrderDto>(`/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    });
  }

  initiatePayment(orderId: string) {
    return this.request<{
      paymentId: string;
      checkoutUrl: string;
      provider: string;
      amountMinor: number;
      currency: string;
    }>('/payments/checkout', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
  }

  simulatePaymentWebhook(orderId: string, status: 'PAID' | 'FAILED') {
    return this.request<{ ok: boolean }>('/payments/webhook', {
      method: 'POST',
      body: JSON.stringify({ orderId, status, providerRef: `SIM-${Date.now()}` }),
    });
  }

  // AI Chatbot
  sendAiMessage(body: { message: string; conversationId?: string; orderType?: string }) {
    return this.request<AiChatResponseDto>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // Admin & KDS
  getAdminDashboard() {
    return this.request<DashboardStatsDto>('/admin/dashboard');
  }

  getAdminCustomers() {
    return this.request<AdminCustomerDto[]>('/admin/customers');
  }

  getAdminOrders() {
    return this.request<AdminOrderDto[]>('/admin/orders');
  }

  getAdminCategories() {
    return this.request<{ id: string; name: string; slug: string }[]>('/admin/categories');
  }

  getAdminMenuItems() {
    return this.request<MenuItemDto[]>('/admin/menu/items');
  }

  getKitchenOrders() {
    return this.request<OrderDto[]>('/kitchen/orders');
  }

  createAdminMenuItem(body: Record<string, unknown>) {
    return this.request<MenuItemDto>('/admin/menu/items', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateAdminMenuItem(id: string, body: { isAvailable?: boolean; priceMinor?: number; imageUrl?: string | null }) {
    return this.request<MenuItemDto>(`/admin/menu/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  uploadAdminMenuImage(body: { mimeType: string; base64Data: string }) {
    return this.request<{ imageUrl: string }>('/admin/upload-image', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateAdminOrderPaymentStatus(id: string, paymentStatus: PaymentStatus) {
    return this.request<AdminOrderDto>(`/admin/orders/${id}/payment-status`, {
      method: 'PATCH',
      body: JSON.stringify({ paymentStatus }),
    });
  }

  restockInventory(id: string, deltaQty: number, reason = 'Admin restock') {
    return this.request<Record<string, unknown>>(`/admin/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ deltaQty, reason }),
    });
  }

  getAdminAiLogs() {
    return this.request<AdminAiConversationDto[]>('/admin/ai/logs');
  }

  getInventory() {
    return this.request<Record<string, unknown>[]>('/admin/inventory');
  }

  getTables() {
    return this.request<Record<string, unknown>[]>('/admin/tables');
  }
}
