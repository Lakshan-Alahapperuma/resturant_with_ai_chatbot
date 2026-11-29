'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bot,
  CheckCircle2,
  ClipboardList,
  Flame,
  LogIn,
  LogOut,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  Utensils,
  X,
} from 'lucide-react';
import {
  formatCurrencyMinor,
  OrderChannel,
  OrderType,
  PaymentMethod,
  type AiChatResponseDto,
  type CartSummaryDto,
  type MenuItemDto,
  type OrderDto,
} from '@restaurant/shared-types';
import { ChatMessageContent } from '../components/ChatMessageContent';
import { apiClient } from '../lib/api';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  cards?: AiChatResponseDto['cards'];
  suggestions?: string[];
}

export default function CustomerHomePage() {
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [cart, setCart] = useState<CartSummaryDto | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dietaryFilter, setDietaryFilter] = useState<string>('');
  const [orderType, setOrderType] = useState<OrderType>(OrderType.TAKEAWAY);
  const [tableNumber, setTableNumber] = useState('T-03');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [couponInput, setCouponInput] = useState('');

  // Drawers & Modals
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [myOrders, setMyOrders] = useState<OrderDto[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [pendingAction, setPendingAction] = useState<'checkout' | 'ai_confirm' | null>(null);

  // Auth state
  const [authUser, setAuthUser] = useState<{ id: string; email: string; fullName: string; role: string } | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Customization modal state
  const [activeItem, setActiveItem] = useState<MenuItemDto | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<string[]>([]);
  const [itemQty, setItemQty] = useState(1);
  const [specialNotes, setSpecialNotes] = useState('');

  // AI Assistant state
  const [aiLoading, setAiLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      content:
        "Hi! I'm your Saffron & Flame AI Waiter. Ask me for today's menu, dietary recommendations, or tell me what to customize and add to your cart.",
      suggestions: [
        "What is today's menu?",
        'I want 2 chicken burgers with extra cheese and no onions',
        'Show vegan options',
      ],
    },
  ]);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  async function refreshData(attempt = 1) {
    if (attempt === 1) {
      setLoadingMenu(true);
      setMenuError(null);
    }
    try {
      const [today, cartRes] = await Promise.all([apiClient.getTodayMenu(), apiClient.getCart()]);
      setMenuItems(today.items);
      setCart(cartRes);
      setMenuError(null);
      setLoadingMenu(false);
      setStatusMessage((prev) => (prev?.startsWith('Waking up kitchen server') ? null : prev));
    } catch (err) {
      if (attempt < 15) {
        setStatusMessage('Waking up kitchen server (first load after idle may take ~45s)...');
        setTimeout(() => {
          void refreshData(attempt + 1);
        }, 4000);
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to reach backend API';
      setLoadingMenu(false);
      setMenuError(message);
      setStatusMessage(message);
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedUser = localStorage.getItem('rp_user');
      const savedToken = localStorage.getItem('rp_token');
      if (savedUser && savedToken) {
        try {
          setAuthUser(JSON.parse(savedUser));
        } catch {
          localStorage.removeItem('rp_user');
        }
      }
      const tableParam = new URLSearchParams(window.location.search).get('table');
      if (tableParam) {
        setOrderType(OrderType.DINE_IN);
        setTableNumber(tableParam);
      }
    }
    refreshData();
  }, []);

  useEffect(() => {
    if (aiOpen) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, aiOpen, aiLoading]);

  const categories = ['all', ...Array.from(new Set(menuItems.map((m) => m.categoryName)))];
  const filteredItems = menuItems.filter((item) => {
    const matchesCat = categoryFilter === 'all' || item.categoryName === categoryFilter;
    const matchesDiet = !dietaryFilter || item.dietaryTags.includes(dietaryFilter);
    const matchesSearch =
      !search.trim() ||
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesDiet && matchesSearch;
  });

  const cartItemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  function openCustomize(item: MenuItemDto) {
    setActiveItem(item);
    setSelectedModifiers([]);
    setItemQty(1);
    setSpecialNotes('');
  }

  function toggleModifier(optionId: string, maxSelect: number, groupOptionIds: string[]) {
    setSelectedModifiers((prev) => {
      if (prev.includes(optionId)) {
        return prev.filter((id) => id !== optionId);
      }
      if (maxSelect === 1) {
        return [...prev.filter((id) => !groupOptionIds.includes(id)), optionId];
      }
      return [...prev, optionId];
    });
  }

  async function handleAddToCart() {
    if (!activeItem) return;
    try {
      const updated = await apiClient.addToCart({
        menuItemId: activeItem.id,
        quantity: itemQty,
        modifierOptionIds: selectedModifiers,
        specialInstructions: specialNotes.trim() || undefined,
      });
      setCart(updated);
      setActiveItem(null);
      setStatusMessage(`Added ${activeItem.name} to your cart.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to add item');
    }
  }

  async function handleUpdateQty(cartItemId: string, quantity: number) {
    try {
      const updated =
        quantity <= 0
          ? await apiClient.removeCartItem(cartItemId)
          : await apiClient.updateCartItem(cartItemId, { quantity });
      setCart(updated);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to update cart');
    }
  }

  async function handleApplyCoupon() {
    if (!couponInput.trim()) return;
    try {
      const updated = await apiClient.applyCoupon(couponInput.trim());
      setCart(updated);
      setStatusMessage(`Coupon ${couponInput.toUpperCase()} applied.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Invalid coupon');
    }
  }

  async function completeAuthSession(res: { accessToken: string; user: Record<string, unknown> }) {
    const userObj = {
      id: String(res.user.id),
      email: String(res.user.email),
      fullName: String(res.user.fullName),
      role: String(res.user.role),
    };
    localStorage.setItem('rp_token', res.accessToken);
    localStorage.setItem('rp_user', JSON.stringify(userObj));
    setAuthUser(userObj);
    setAuthModalOpen(false);
    setAuthError(null);

    // Sync/merge guest cart with the authenticated user's cart while keeping all items intact
    const mergedCart = await apiClient.getCart();
    setCart(mergedCart);

    const next = pendingAction;
    setPendingAction(null);
    if (next === 'checkout') {
      setCartOpen(true);
      setStatusMessage(`Signed in as ${userObj.fullName}. Review your cart and click Confirm & Place Order.`);
    } else if (next === 'ai_confirm') {
      setAiOpen(true);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Welcome, **${userObj.fullName}**! Your cart is saved. Click **Confirm and place order** below whenever you're ready.`,
          suggestions: ['Confirm and place order', 'Show my cart'],
        },
      ]);
    } else {
      setStatusMessage(`Signed in as ${userObj.fullName}. Your cart items are preserved.`);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res =
        authMode === 'login'
          ? await apiClient.login({ email: authEmail, password: authPassword })
          : await apiClient.register({
              email: authEmail,
              password: authPassword,
              fullName: authFullName,
              phone: authPhone || undefined,
            });
      await completeAuthSession(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleDemoCustomerLogin() {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await apiClient.login({
        email: 'customer@example.com',
        password: 'Customer123!',
      });
      await completeAuthSession(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    localStorage.removeItem('rp_token');
    localStorage.removeItem('rp_user');
    localStorage.removeItem('rp_cart_session');
    setAuthUser(null);
    setMyOrders([]);
    setStatusMessage('Signed out.');
    await refreshData();
  }

  async function openMyOrders() {
    setOrdersOpen(true);
    try {
      const list = await apiClient.listOrders();
      setMyOrders(list);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to load orders');
    }
  }

  async function executeCheckout() {
    try {
      const order = await apiClient.createOrder({
        orderType,
        channel: OrderChannel.WEB,
        paymentMethod,
        tableNumber: orderType === OrderType.DINE_IN ? tableNumber : undefined,
        deliveryAddress: orderType === OrderType.DELIVERY ? deliveryAddress : undefined,
        idempotencyKey: `web-${Date.now()}`,
      });
      if (paymentMethod === PaymentMethod.ONLINE_CARD) {
        await apiClient.initiatePayment(order.id);
      }
      setPlacedOrderId(order.id);
      setCartOpen(false);
      const refreshedCart = await apiClient.getCart();
      setCart(refreshedCart);
      setStatusMessage(`Order ${order.orderNumber} placed!`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Checkout failed');
    }
  }

  async function handleCheckout() {
    if (!authUser) {
      setPendingAction('checkout');
      setAuthMode('login');
      setAuthError(null);
      setAuthModalOpen(true);
      return;
    }
    await executeCheckout();
  }

  async function sendAiPrompt(promptText?: string) {
    const text = (promptText ?? chatInput).trim();
    if (!text || aiLoading) return;
    if (text.toLowerCase() === 'sign in to confirm order') {
      setPendingAction('ai_confirm');
      setAuthMode('login');
      setAuthError(null);
      setAuthModalOpen(true);
      return;
    }
    setChatInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setAiLoading(true);
    try {
      let res;
      try {
        res = await apiClient.sendAiMessage({
          message: text,
          conversationId,
          orderType,
        });
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (/502|503|504|unavailable|failed to fetch|network/i.test(msg)) {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          res = await apiClient.sendAiMessage({
            message: text,
            conversationId,
            orderType,
          });
        } else {
          throw firstErr;
        }
      }
      setConversationId(res.conversationId);
      if (res.cart) {
        setCart(res.cart);
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          cards: res.cards,
          suggestions: res.suggestedActions,
        },
      ]);
      if (res.requiresAuth) {
        setPendingAction('ai_confirm');
        setAuthMode('login');
        setAuthError(null);
        setAuthModalOpen(true);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'AI service unavailable. Please use the menu.',
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      {/* Clean Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-brand-primary text-white flex items-center justify-center shadow-sm">
              <Utensils className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-stone-900">
                Saffron & Flame Kitchen
              </h1>
              <p className="text-xs text-stone-500">Colombo Flagship · Fresh Daily Menu</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden md:flex rounded-xl bg-stone-100 p-1 text-xs font-medium">
              {([OrderType.DINE_IN, OrderType.TAKEAWAY, OrderType.DELIVERY] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setOrderType(t)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    orderType === t ? 'bg-white shadow-sm text-brand-primary font-semibold' : 'text-stone-600'
                  }`}
                >
                  {t.replace('_', ' ')}
                </button>
              ))}
            </div>

            {/* Account Sign In / Profile */}
            {authUser ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={openMyOrders}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:border-brand-primary hover:text-brand-primary transition"
                >
                  <ClipboardList className="h-3.5 w-3.5 text-brand-primary" />
                  <span className="hidden sm:inline">My Orders</span>
                </button>
                <div className="hidden sm:flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs">
                  <User className="h-3.5 w-3.5 text-brand-primary" />
                  <span className="font-semibold text-stone-800 max-w-[120px] truncate">{authUser.fullName}</span>
                  <button
                    onClick={handleLogout}
                    title="Sign out"
                    className="text-stone-400 hover:text-stone-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="sm:hidden inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white p-2 text-stone-600 hover:text-stone-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setPendingAction(null);
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:border-brand-primary hover:text-brand-primary transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}

            {/* Cart Trigger in Top Bar */}
            <button
              onClick={() => setCartOpen(true)}
              className="relative inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 sm:px-3.5 py-2 text-sm font-semibold text-stone-800 shadow-sm hover:border-brand-primary hover:text-brand-primary transition"
            >
              <ShoppingBag className="h-4 w-4 text-brand-primary" />
              <span className="hidden sm:inline">Cart</span>
              {cart && cart.totalMinor > 0 && (
                <span className="hidden sm:inline text-xs font-bold text-stone-500">
                  · {formatCurrencyMinor(cart.totalMinor, cart.currency)}
                </span>
              )}
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-primary px-1.5 text-[11px] font-bold text-white">
                {cartItemCount}
              </span>
            </button>
          </div>
        </div>
        {/* Mobile Order Type Bar */}
        <div className="md:hidden border-t border-stone-100 px-4 py-2 bg-stone-50/80">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-200/70 p-1 text-[11px] font-semibold">
            {([OrderType.DINE_IN, OrderType.TAKEAWAY, OrderType.DELIVERY] as const).map((t) => (
              <button
                key={t}
                onClick={() => setOrderType(t)}
                className={`py-1.5 rounded-lg transition ${
                  orderType === t ? 'bg-white shadow-sm text-brand-primary font-bold' : 'text-stone-600'
                }`}
              >
                {t.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Notification Banner */}
      {statusMessage && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-sm text-amber-900">
          <div className="mx-auto max-w-7xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span>{statusMessage}</span>
              {placedOrderId && (
                <Link href={`/orders/${placedOrderId}`} className="font-semibold underline text-brand-primary">
                  Track Live Order →
                </Link>
              )}
            </div>
            <button onClick={() => setStatusMessage(null)} className="text-amber-700 hover:text-amber-950">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Clean Full-Width Restaurant Homepage */}
      <main className="mx-auto max-w-7xl w-full flex-1 px-4 sm:px-6 pt-5 pb-24 sm:py-8 space-y-6 sm:space-y-8">
        {/* Minimal Hero Section */}
        <section className="rounded-3xl bg-gradient-to-r from-brand-slate via-stone-900 to-stone-800 text-white p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-sm">
          <div className="space-y-2 max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-amber-300">
              <Sparkles className="h-3.5 w-3.5" /> Today’s Fresh Selection
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Crafted fresh to order, served your way.
            </h2>
            <p className="text-sm text-stone-300">
              Explore our signature rice bowls, burgers, wood-fired pizzas, and pasta — or tap the AI assistant
              at the bottom right to order naturally in seconds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark transition shadow-sm"
            >
              <Bot className="h-4 w-4" /> Order with AI Waiter
            </button>
          </div>
        </section>

        {/* Search & Filters */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3.5 top-3.5 text-stone-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search burgers, fried rice, pasta, beverages..."
                className="w-full rounded-xl border border-stone-200 bg-white pl-10 pr-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              />
            </div>
            <select
              value={dietaryFilter}
              onChange={(e) => setDietaryFilter(e.target.value)}
              className="rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm shadow-sm"
            >
              <option value="">All Dietary Preferences</option>
              <option value="halal">Halal</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="gluten-free">Gluten-Free</option>
            </select>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  categoryFilter === cat
                    ? 'bg-brand-primary text-white shadow-sm'
                    : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                {cat === 'all' ? 'All Menu' : cat}
              </button>
            ))}
          </div>
        </section>

        {/* Clean Multi-Column Menu Grid */}
        {loadingMenu ? (
          <div className="p-12 text-center text-sm text-stone-500 bg-white rounded-2xl border border-stone-200">
            Loading today’s fresh menu...
          </div>
        ) : menuError ? (
          <div className="p-12 text-center space-y-3 bg-white rounded-2xl border border-stone-200">
            <p className="text-sm text-stone-600">{menuError}</p>
            <button
              onClick={() => void refreshData(1)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark transition"
            >
              Retry Loading Menu
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-sm text-stone-500 bg-white rounded-2xl border border-stone-200">
            No menu items match your current filter.
          </div>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 pb-16">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="group bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  {item.imageUrl && (
                    <div className="overflow-hidden h-44 bg-stone-100">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-stone-900 leading-snug">{item.name}</h3>
                      <span className="font-bold text-sm text-brand-primary whitespace-nowrap">
                        {formatCurrencyMinor(item.priceMinor, item.currency)}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 line-clamp-2 leading-relaxed">{item.description}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.dietaryTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-semibold uppercase"
                        >
                          {tag}
                        </span>
                      ))}
                      {item.spiceLevel > 1 && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 text-orange-700 px-2 py-0.5 text-[10px] font-semibold">
                          <Flame className="h-3 w-3" /> Spicy
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  <button
                    onClick={() => openCustomize(item)}
                    className="w-full rounded-xl bg-stone-900 text-white py-2.5 text-xs font-semibold hover:bg-brand-primary transition"
                  >
                    Customize & Add
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </main>

      {/* Slide-Over My Orders Drawer */}
      {ordersOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="h-5 w-5 text-brand-primary" />
                <div>
                  <h2 className="font-bold text-stone-900">My Orders</h2>
                  <p className="text-xs text-stone-500">Recent orders & live status</p>
                </div>
              </div>
              <button
                onClick={() => setOrdersOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {myOrders.length === 0 ? (
                <p className="text-xs text-stone-500 text-center py-12">No orders placed yet.</p>
              ) : (
                myOrders.map((o) => (
                  <div key={o.id} className="rounded-2xl border border-stone-200 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-stone-900">{o.orderNumber}</span>
                      <span className="rounded-full bg-amber-50 text-amber-800 px-2.5 py-0.5 text-[11px] font-semibold">
                        {o.status}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500">
                      {o.orderType} · {o.items.length} item(s) · {formatCurrencyMinor(o.totalMinor, o.currency)}
                    </p>
                    <Link
                      href={`/orders/${o.id}`}
                      onClick={() => setOrdersOpen(false)}
                      className="inline-block text-xs font-semibold text-brand-primary hover:underline"
                    >
                      Track Live Order →
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-5 w-5 text-brand-primary" />
                <div>
                  <h2 className="font-bold text-stone-900">Your Order Cart</h2>
                  <p className="text-xs text-stone-500">Synced across Menu & AI Assistant</p>
                </div>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {!cart || cart.items.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <ShoppingBag className="h-10 w-10 text-stone-300 mx-auto" />
                  <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
                  <p className="text-xs text-stone-500">Add meals from the menu or ask the AI Assistant.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {cart.items.map((item) => (
                    <div key={item.id} className="border border-stone-200 rounded-xl p-3 space-y-2">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <p className="text-sm font-semibold text-stone-900">{item.name}</p>
                          {item.modifiers.length > 0 && (
                            <p className="text-xs text-stone-500">
                              {item.modifiers.map((m) => m.name).join(', ')}
                            </p>
                          )}
                          {item.specialInstructions && (
                            <p className="text-xs text-amber-700">Note: {item.specialInstructions}</p>
                          )}
                        </div>
                        <span className="text-sm font-bold text-stone-900">
                          {formatCurrencyMinor(item.lineTotalMinor, cart.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="inline-flex items-center gap-3 rounded-lg border border-stone-200 px-2.5 py-1">
                          <button onClick={() => handleUpdateQty(item.id, item.quantity - 1)}>
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-bold">{item.quantity}</span>
                          <button onClick={() => handleUpdateQty(item.id, item.quantity + 1)}>
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => handleUpdateQty(item.id, 0)}
                          className="text-stone-400 hover:text-red-600"
                          title="Remove"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Coupon & Order Options */}
              <div className="pt-2 space-y-3 border-t border-stone-100">
                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Promo code (e.g. WELCOME10)"
                    className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                  <button
                    onClick={handleApplyCoupon}
                    className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold hover:bg-stone-50"
                  >
                    Apply
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1 text-xs font-medium">
                  {([OrderType.DINE_IN, OrderType.TAKEAWAY, OrderType.DELIVERY] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setOrderType(t)}
                      className={`py-1.5 rounded-lg transition ${
                        orderType === t ? 'bg-white shadow-sm text-brand-primary font-semibold' : 'text-stone-600'
                      }`}
                    >
                      {t.replace('_', ' ')}
                    </button>
                  ))}
                </div>

                {orderType === OrderType.DINE_IN && (
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">Table Number</label>
                    <input
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                    />
                  </div>
                )}

                {orderType === OrderType.DELIVERY && (
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">Delivery Address</label>
                    <input
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Street address, Colombo"
                      className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value={PaymentMethod.CASH}>Cash / Pay at Counter</option>
                    <option value={PaymentMethod.ONLINE_CARD}>Online Card (PayHere Sandbox)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-3">
              {cart && (
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal</span>
                    <span>{formatCurrencyMinor(cart.subtotalMinor, cart.currency)}</span>
                  </div>
                  {cart.discountMinor > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>Discount ({cart.couponCode})</span>
                      <span>-{formatCurrencyMinor(cart.discountMinor, cart.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-stone-900 pt-1">
                    <span>Total</span>
                    <span>{formatCurrencyMinor(cart.totalMinor, cart.currency)}</span>
                  </div>
                </div>
              )}

              <button
                disabled={!cart || cart.items.length === 0}
                onClick={handleCheckout}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary text-white py-3 text-sm font-semibold hover:bg-brand-dark disabled:opacity-40 transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                {authUser ? 'Confirm & Place Order' : 'Sign In to Confirm & Place Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating AI Bot Launcher (when closed) */}
      {!aiOpen && (
        <button
          onClick={() => setAiOpen(true)}
          aria-label="Open AI Ordering Assistant"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 group flex items-center gap-2.5 rounded-full bg-brand-slate text-white pl-3.5 pr-4 py-3 sm:pl-4 sm:pr-5 sm:py-3.5 shadow-xl hover:bg-stone-800 transition-all hover:scale-105 border border-white/10"
        >
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-brand-primary text-white">
            <Bot className="h-4 w-4" />
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-brand-slate" />
          </span>
          <div className="text-left">
            <p className="text-xs font-bold leading-tight">AI Waiter</p>
            <p className="text-[10px] text-stone-300 leading-tight">Ask or order</p>
          </div>
        </button>
      )}

      {/* Professional Pop-up AI Ordering Chatbot Widget */}
      {aiOpen && (
        <div className="fixed inset-x-2 bottom-2 top-16 sm:inset-auto sm:bottom-5 sm:right-5 z-50 sm:w-[410px] sm:h-[580px] sm:max-h-[82vh] bg-white rounded-3xl shadow-2xl border border-stone-200 flex flex-col overflow-hidden">
          {/* Chat Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-brand-slate to-stone-800 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="relative h-9 w-9 rounded-2xl bg-brand-primary flex items-center justify-center shadow-sm">
                <Bot className="h-5 w-5 text-white" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-brand-slate" />
              </div>
              <div>
                <h2 className="text-sm font-bold leading-tight">Saffron AI Assistant</h2>
                <p className="text-[11px] text-stone-300">Live menu & prices · Synced cart</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {cartItemCount > 0 && (
                <button
                  onClick={() => setCartOpen(true)}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-white/20"
                >
                  Cart ({cartItemCount})
                </button>
              )}
              <button
                onClick={() => setAiOpen(false)}
                aria-label="Minimize AI Assistant"
                className="rounded-lg p-1.5 text-stone-300 hover:bg-white/10 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-stone-50/80">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 mb-1 px-1">
                    <span className="h-4 w-4 rounded-full bg-brand-primary text-white flex items-center justify-center">
                      <Bot className="h-2.5 w-2.5" />
                    </span>
                    <span className="text-[10px] font-semibold text-stone-500">Saffron AI</span>
                  </div>
                )}

                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 shadow-sm ${
                    m.role === 'user'
                      ? 'bg-brand-primary text-white text-[13px] leading-relaxed rounded-br-sm'
                      : 'bg-white text-stone-800 border border-stone-200/80 rounded-bl-sm'
                  }`}
                >
                  {m.role === 'user' ? m.content : <ChatMessageContent content={m.content} />}
                </div>

                {m.cards && m.cards.length > 0 && (
                  <div className="mt-2 grid grid-cols-1 gap-2 w-full">
                    {m.cards.map((card, cIdx) => {
                      const matchedMenuItem = card.menuItemId
                        ? menuItems.find((item) => item.id === card.menuItemId)
                        : undefined;
                      const orderId =
                        typeof card.payload?.orderId === 'string' ? card.payload.orderId : null;

                      return (
                        <div
                          key={cIdx}
                          className="rounded-2xl border border-stone-200/90 p-3 bg-white shadow-sm flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {card.imageUrl ? (
                              <img
                                src={card.imageUrl}
                                alt={card.title}
                                className="h-11 w-11 rounded-xl object-cover shrink-0"
                              />
                            ) : card.type === 'order_confirmation' || card.type === 'order_status' ? (
                              <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                <CheckCircle2 className="h-5 w-5" />
                              </div>
                            ) : null}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-stone-900 truncate">{card.title}</p>
                              {card.subtitle && (
                                <p className="text-[11px] text-stone-500 line-clamp-1">{card.subtitle}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {typeof card.priceMinor === 'number' && (
                              <span className="text-xs font-bold text-brand-primary whitespace-nowrap">
                                {formatCurrencyMinor(card.priceMinor)}
                              </span>
                            )}
                            {matchedMenuItem && (
                              <button
                                onClick={() => openCustomize(matchedMenuItem)}
                                className="rounded-lg bg-stone-900 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-brand-primary transition"
                              >
                                Add
                              </button>
                            )}
                            {orderId && (
                              <Link
                                href={`/orders/${orderId}`}
                                className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-500 transition"
                              >
                                Track →
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.suggestions && m.suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.suggestions.map((sug) => (
                      <button
                        key={sug}
                        onClick={() => sendAiPrompt(sug)}
                        className="text-[11px] font-medium rounded-full border border-stone-200 bg-white px-3 py-1.5 text-stone-700 hover:border-brand-primary hover:text-brand-primary shadow-sm transition"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {aiLoading && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-sm bg-white border border-stone-200 px-4 py-3 shadow-sm flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-stone-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 rounded-full bg-stone-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 rounded-full bg-stone-400 animate-bounce" />
                </div>
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendAiPrompt();
            }}
            className="p-3 border-t border-stone-200 bg-white flex items-center gap-2"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about menu or order naturally..."
              className="flex-1 rounded-full border border-stone-200 bg-stone-50 px-4 py-2 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
            />
            <button
              type="submit"
              disabled={aiLoading || !chatInput.trim()}
              aria-label="Send message"
              className="h-9 w-9 rounded-full bg-brand-primary text-white flex items-center justify-center hover:bg-brand-dark disabled:opacity-40 transition shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Customer Login / Registration Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-stone-200">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  {authMode === 'login' ? 'Sign In to Place Order' : 'Create Customer Account'}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {pendingAction
                    ? 'Only signed-in customers can confirm and place orders. Your cart items are saved.'
                    : 'Sign in for faster checkout and live order tracking.'}
                </p>
              </div>
              <button
                onClick={() => {
                  setAuthModalOpen(false);
                  setPendingAction(null);
                }}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg transition ${
                  authMode === 'login' ? 'bg-white shadow-sm text-brand-primary' : 'text-stone-600'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg transition ${
                  authMode === 'register' ? 'bg-white shadow-sm text-brand-primary' : 'text-stone-600'
                }`}
              >
                Create Account
              </button>
            </div>

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
              {authMode === 'register' && (
                <>
                  <div>
                    <label className="block font-medium text-stone-700 mb-1">Full Name</label>
                    <input
                      required
                      value={authFullName}
                      onChange={(e) => setAuthFullName(e.target.value)}
                      placeholder="Amaya Fernando"
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-700 mb-1">Phone (optional)</label>
                    <input
                      value={authPhone}
                      onChange={(e) => setAuthPhone(e.target.value)}
                      placeholder="+94 77 555 1234"
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-medium text-stone-700 mb-1">Email</label>
                <input
                  required
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">Password</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2.5"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-xl bg-brand-primary text-white py-2.5 text-sm font-semibold hover:bg-brand-dark disabled:opacity-50"
              >
                {authSubmitting
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? pendingAction
                      ? 'Sign In & Confirm Order'
                      : 'Sign In'
                    : pendingAction
                      ? 'Create Account & Confirm Order'
                      : 'Create Account'}
              </button>
            </form>

            <div className="border-t border-stone-100 pt-3">
              <button
                type="button"
                disabled={authSubmitting}
                onClick={handleDemoCustomerLogin}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                Quick Demo Customer Sign-In (customer@example.com)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customization Modal */}
      {activeItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-stone-900">{activeItem.name}</h3>
                <p className="text-xs font-semibold text-brand-primary">
                  {formatCurrencyMinor(activeItem.priceMinor)}
                </p>
              </div>
              <button onClick={() => setActiveItem(null)} className="text-stone-400 hover:text-stone-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            {activeItem.modifierGroups.map((group) => {
              const groupIds = group.options.map((o) => o.id);
              return (
                <div key={group.id} className="space-y-2 border-t border-stone-100 pt-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-stone-800">{group.name}</span>
                    <span className="text-[11px] text-stone-400">
                      {group.maxSelect === 1 ? 'Choose 1' : `Up to ${group.maxSelect}`}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {group.options.map((opt) => {
                      const checked = selectedModifiers.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className="flex items-center justify-between rounded-xl border border-stone-200 px-3 py-2 text-xs cursor-pointer hover:bg-stone-50"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type={group.maxSelect === 1 ? 'radio' : 'checkbox'}
                              checked={checked}
                              onChange={() => toggleModifier(opt.id, group.maxSelect, groupIds)}
                            />
                            <span>{opt.name}</span>
                          </div>
                          <span className="font-medium text-stone-600">
                            {opt.priceMinor > 0 ? `+${formatCurrencyMinor(opt.priceMinor)}` : 'Included'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Special Instructions</label>
              <input
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                placeholder="e.g. No onions, sauce on the side"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="inline-flex items-center gap-3 rounded-xl border border-stone-200 px-3 py-1.5">
                <button onClick={() => setItemQty((q) => Math.max(1, q - 1))}>
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-sm font-bold">{itemQty}</span>
                <button onClick={() => setItemQty((q) => q + 1)}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={handleAddToCart}
                className="rounded-xl bg-brand-primary text-white px-5 py-2.5 text-sm font-semibold hover:bg-brand-dark"
              >
                Add to Cart
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
