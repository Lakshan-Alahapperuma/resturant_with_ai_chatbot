'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  Bot,
  CheckCircle2,
  ImagePlus,
  Layers,
  LogOut,
  Menu,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { resolveApiBaseUrl, RestaurantApiClient } from '@restaurant/api-client';
import {
  formatCurrencyMinor,
  OrderStatus,
  PaymentStatus,
  UserRole,
  type AdminAiConversationDto,
  type AdminCustomerDto,
  type AdminOrderDto,
  type DashboardStatsDto,
  type MenuItemDto,
} from '@restaurant/shared-types';
import { AdminLoginCard, type AdminSessionUser } from '../components/AdminLoginCard';

const adminClient = new RestaurantApiClient({
  baseUrl: () => resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL),
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem('rp_admin_token') : null),
});

type AdminTab = 'overview' | 'customers' | 'orders' | 'menu' | 'inventory' | 'tables' | 'ai_logs';

export default function AdminPortalPage() {
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [stats, setStats] = useState<DashboardStatsDto | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerDto[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');

  const [orders, setOrders] = useState<AdminOrderDto[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');

  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [showNewItemForm, setShowNewItemForm] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategoryId, setNewItemCategoryId] = useState('');
  const [newItemPriceLkr, setNewItemPriceLkr] = useState('');
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemDietary, setNewItemDietary] = useState('');
  const [newItemImageUrl, setNewItemImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [inventory, setInventory] = useState<Record<string, unknown>[]>([]);
  const [tables, setTables] = useState<Record<string, unknown>[]>([]);
  const [aiLogs, setAiLogs] = useState<AdminAiConversationDto[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [dashboard, custList, orderList, menu, cats, inv, tbl, logs] = await Promise.all([
        adminClient.getAdminDashboard(),
        adminClient.getAdminCustomers(),
        adminClient.getAdminOrders(),
        adminClient.getAdminMenuItems(),
        adminClient.getAdminCategories(),
        adminClient.getInventory(),
        adminClient.getTables(),
        adminClient.getAdminAiLogs(),
      ]);
      setStats(dashboard);
      setCustomers(custList);
      if (custList.length > 0 && !selectedCustomerId) {
        setSelectedCustomerId(custList[0].id);
      }
      setOrders(orderList);
      setMenuItems(menu);
      setCategories(cats);
      if (cats.length > 0 && !newItemCategoryId) {
        setNewItemCategoryId(cats[0].id);
      }
      setInventory(inv);
      setTables(tbl);
      setAiLogs(logs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication required');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const token = localStorage.getItem('rp_admin_token');
    const rawUser = localStorage.getItem('rp_admin_user');
    if (token && rawUser) {
      try {
        const parsed = JSON.parse(rawUser) as AdminSessionUser;
        if (parsed.role === UserRole.ADMIN || parsed.role === UserRole.MANAGER) {
          setAdminUser(parsed);
          setAuthChecked(true);
          loadAll();
          return;
        }
      } catch {
        localStorage.removeItem('rp_admin_user');
      }
    }
    if (token) {
      localStorage.removeItem('rp_admin_token');
    }
    setAuthChecked(true);
    router.replace('/login');
  }, [router]);

  function handleLogout() {
    localStorage.removeItem('rp_admin_token');
    localStorage.removeItem('rp_admin_user');
    setAdminUser(null);
    setStats(null);
    setCustomers([]);
    setOrders([]);
    setNotice(null);
    setError(null);
    router.replace('/login');
  }

  async function handleOrderStatusChange(orderId: string, status: OrderStatus) {
    try {
      await adminClient.updateOrderStatus(orderId, status);
      setNotice(`Order status updated to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update order status');
    }
  }

  async function handleMarkOrderPaid(orderId: string) {
    try {
      await adminClient.updateAdminOrderPaymentStatus(orderId, PaymentStatus.PAID);
      setNotice('Order marked as PAID.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update payment status');
    }
  }

  async function handleToggleAvailability(item: MenuItemDto) {
    try {
      await adminClient.updateAdminMenuItem(item.id, { isAvailable: !item.isAvailable });
      setNotice(`${item.name} is now ${!item.isAvailable ? 'Available' : 'Out of Stock'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update menu item');
    }
  }

  async function handleImageFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }
    setUploadingImage(true);
    setError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read selected image file'));
        reader.readAsDataURL(file);
      });
      const uploaded = await adminClient.uploadAdminMenuImage({
        mimeType: file.type,
        base64Data,
      });
      setNewItemImageUrl(uploaded.imageUrl);
      setNotice('Image uploaded successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleCreateMenuItem(e: React.FormEvent) {
    e.preventDefault();
    const priceMinor = Math.round(Number(newItemPriceLkr) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
      setError('Enter a valid price in LKR');
      return;
    }
    try {
      await adminClient.createAdminMenuItem({
        name: newItemName.trim(),
        categoryId: newItemCategoryId,
        description: newItemDesc.trim(),
        priceMinor,
        imageUrl: newItemImageUrl.trim() || undefined,
        dietaryTags: newItemDietary
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      });
      setNewItemName('');
      setNewItemPriceLkr('');
      setNewItemDesc('');
      setNewItemDietary('');
      setNewItemImageUrl('');
      setShowNewItemForm(false);
      setNotice('New menu item created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create menu item');
    }
  }

  async function handleRestock(ingredientId: string, deltaQty: number) {
    try {
      await adminClient.restockInventory(ingredientId, deltaQty, 'Admin portal restock');
      setNotice(`Restocked +${deltaQty} units.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restock ingredient');
    }
  }

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.phone ?? '').toLowerCase().includes(q)
    );
  });

  const selectedCustomer =
    filteredCustomers.find((c) => c.id === selectedCustomerId) ?? filteredCustomers[0] ?? null;

  const filteredOrders = orders.filter(
    (o) => orderStatusFilter === 'ALL' || o.status === orderStatusFilter,
  );

  // Dedicated Admin Login Gate
  if (!authChecked) {
    return null;
  }

  if (!adminUser) {
    return (
      <AdminLoginCard
        onSuccess={(userObj) => {
          setAdminUser(userObj);
          loadAll();
        }}
      />
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3; badge?: number }[] = [
    { id: 'overview', label: 'Dashboard & Reports', icon: BarChart3 },
    { id: 'customers', label: 'Registered Customers', icon: Users, badge: customers.length },
    { id: 'orders', label: 'Orders Management', icon: ShoppingBag, badge: orders.length },
    { id: 'menu', label: 'Menu Management', icon: UtensilsCrossed },
    { id: 'inventory', label: 'Inventory & Alerts', icon: Package, badge: stats?.lowStockCount },
    { id: 'tables', label: 'Tables & QR Codes', icon: QrCode },
    { id: 'ai_logs', label: 'AI Assistant Logs', icon: Bot, badge: aiLogs.length },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-slate-900 text-white p-5 flex-col justify-between shrink-0">
        <div className="space-y-6">
          <div className="px-1">
            <h1 className="text-base font-bold tracking-tight">Saffron & Flame Admin</h1>
            <p className="text-xs text-slate-400">Operations & AI Control</p>
          </div>

          <nav className="space-y-1 text-sm">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                    activeTab === item.id
                      ? 'bg-orange-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                        activeTab === item.id ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pb-10 text-[11px] text-slate-500 px-1">
          Role-protected portal · JWT RBAC
        </div>
      </aside>

      {/* Mobile Slide-Out Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-black/50 backdrop-blur-[1px]">
          <aside className="w-72 max-w-[85vw] bg-slate-900 text-white p-5 flex flex-col justify-between h-full shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-base font-bold tracking-tight">Saffron & Flame Admin</h1>
                  <p className="text-xs text-slate-400">Operations & AI Control</p>
                </div>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-1 text-sm">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                        activeTab === item.id
                          ? 'bg-orange-600 text-white font-semibold'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-slate-800 text-slate-300">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="text-xs text-slate-400 border-t border-slate-800 pt-3">
              Signed in as {adminUser.fullName} ({adminUser.role})
            </div>
          </aside>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (responsive across mobile & desktop) */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h2>
              <p className="text-xs text-slate-500">Colombo Flagship (CMB-01)</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <div className="leading-tight">
                <p className="font-semibold text-slate-900">{adminUser.fullName}</p>
                <p className="text-[10px] font-bold text-emerald-700">{adminUser.role}</p>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:text-rose-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {/* Mobile Quick Tab Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === item.id
                  ? 'bg-orange-600 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 overflow-y-auto">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800 flex justify-between">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="text-xs font-bold">
                Dismiss
              </button>
            </div>
          )}

          {notice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex justify-between">
              <span>{notice}</span>
              <button onClick={() => setNotice(null)} className="text-xs font-bold">
                Dismiss
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {activeTab === 'overview' && stats && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">Today’s Revenue</p>
                  <p className="text-2xl font-bold mt-1">{formatCurrencyMinor(stats.todayRevenueMinor)}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    All-time: {formatCurrencyMinor(stats.totalRevenueMinor ?? stats.todayRevenueMinor)}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">Active Kitchen Orders</p>
                  <p className="text-2xl font-bold mt-1 flex items-center gap-2">
                    <Layers className="h-5 w-5 text-orange-600" /> {stats.activeKitchenOrders}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">Today’s orders: {stats.todayOrderCount}</p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">Registered Customers</p>
                  <p className="text-2xl font-bold mt-1 flex items-center gap-2">
                    <Users className="h-5 w-5 text-emerald-600" /> {stats.registeredCustomerCount ?? customers.length}
                  </p>
                  <button
                    onClick={() => setActiveTab('customers')}
                    className="text-[11px] text-orange-600 font-semibold mt-1 hover:underline"
                  >
                    View customer orders →
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">AI Chatbot Orders Today</p>
                  <p className="text-2xl font-bold mt-1 flex items-center gap-2">
                    <Bot className="h-5 w-5 text-indigo-600" /> {stats.aiOrdersToday}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <p className="text-xs text-slate-500">Low Stock Alerts</p>
                  <p className="text-2xl font-bold mt-1 text-rose-600">{stats.lowStockCount}</p>
                  <button
                    onClick={() => setActiveTab('inventory')}
                    className="text-[11px] text-rose-600 font-semibold mt-1 hover:underline"
                  >
                    Manage stock →
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-bold text-sm mb-3">Top Ordered Items (All-Time)</h3>
                  <div className="space-y-2 text-sm">
                    {stats.topItems.map((item) => (
                      <div key={item.name} className="flex justify-between border-b border-slate-100 pb-2">
                        <span>
                          {item.name} <span className="text-xs text-slate-400">({item.quantity} sold)</span>
                        </span>
                        <span className="font-semibold">{formatCurrencyMinor(item.revenueMinor)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-bold text-sm mb-3">Recent Orders</h3>
                  <div className="space-y-2 text-sm">
                    {orders.slice(0, 5).map((o) => (
                      <div key={o.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <div>
                          <span className="font-semibold">{o.orderNumber}</span>{' '}
                          <span className="text-xs text-slate-500">
                            · {o.user?.fullName ?? o.customerName ?? 'Guest'} ({o.channel})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                            {o.status}
                          </span>
                          <span className="font-semibold">{formatCurrencyMinor(o.totalMinor, o.currency)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* REGISTERED CUSTOMERS & THEIR ORDERS */}
          {activeTab === 'customers' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-4">
                <div className="relative">
                  <Search className="h-4 w-4 absolute left-3.5 top-3 text-slate-400" />
                  <input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search registered customers by name, email, or phone..."
                    className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Orders</th>
                        <th className="px-4 py-3">Total Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCustomers.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-8 text-center text-xs text-slate-500">
                            No registered customers found.
                          </td>
                        </tr>
                      ) : (
                        filteredCustomers.map((c) => {
                          const active = selectedCustomer?.id === c.id;
                          return (
                            <tr
                              key={c.id}
                              onClick={() => setSelectedCustomerId(c.id)}
                              className={`cursor-pointer transition ${
                                active ? 'bg-orange-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-4 py-3">
                                <p className="font-semibold text-slate-900">{c.fullName}</p>
                                <p className="text-xs text-slate-500">{c.email}</p>
                                {c.phone && <p className="text-[11px] text-slate-400">{c.phone}</p>}
                              </td>
                              <td className="px-4 py-3 font-semibold">{c.orderCount}</td>
                              <td className="px-4 py-3 font-semibold text-orange-700">
                                {formatCurrencyMinor(c.totalSpentMinor)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Selected Customer's Order History */}
              <div className="lg:col-span-6">
                {selectedCustomer ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                    <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">{selectedCustomer.fullName}</h3>
                        <p className="text-xs text-slate-500">
                          {selectedCustomer.email} {selectedCustomer.phone ? `· ${selectedCustomer.phone}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Registered: {new Date(selectedCustomer.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Lifetime Spend</p>
                        <p className="text-lg font-bold text-orange-600">
                          {formatCurrencyMinor(selectedCustomer.totalSpentMinor)}
                        </p>
                      </div>
                    </div>

                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Customer Orders ({selectedCustomer.orders.length})
                    </h4>

                    {selectedCustomer.orders.length === 0 ? (
                      <p className="text-xs text-slate-500 py-8 text-center">
                        This customer has not placed any orders yet.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                        {selectedCustomer.orders.map((ord) => (
                          <div key={ord.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-slate-900">{ord.orderNumber}</span>
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                                  {ord.channel}
                                </span>
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                                  {ord.orderType}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="rounded-full bg-indigo-50 text-indigo-700 px-2.5 py-0.5 text-[11px] font-semibold">
                                  {ord.status}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    ord.paymentStatus === PaymentStatus.PAID
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {ord.paymentStatus}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1 text-xs text-slate-700 border-t border-slate-100 pt-2">
                              {ord.items.map((item) => (
                                <div key={item.id} className="flex justify-between">
                                  <div>
                                    <span className="font-medium">
                                      {item.quantity} × {item.itemNameSnapshot}
                                    </span>
                                    {item.modifiers.length > 0 && (
                                      <span className="text-slate-400">
                                        {' '}
                                        ({item.modifiers.map((m) => m.nameSnapshot).join(', ')})
                                      </span>
                                    )}
                                    {item.specialInstructions && (
                                      <p className="text-[11px] text-amber-700">Note: {item.specialInstructions}</p>
                                    )}
                                  </div>
                                  <span className="font-semibold">
                                    {formatCurrencyMinor(item.lineTotalMinor, ord.currency)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                              <span className="text-slate-400">{new Date(ord.createdAt).toLocaleString()}</span>
                              <span className="font-bold text-slate-900">
                                Total: {formatCurrencyMinor(ord.totalMinor, ord.currency)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                    Select a registered customer to inspect their order history.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ORDERS MANAGEMENT */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {['ALL', ...Object.values(OrderStatus)].map((st) => (
                  <button
                    key={st}
                    onClick={() => setOrderStatusFilter(st)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      orderStatusFilter === st
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Channel / Type</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="px-4 py-3">
                          <p className="font-bold">{ord.orderNumber}</p>
                          <p className="text-[11px] text-slate-400">{new Date(ord.createdAt).toLocaleString()}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{ord.user?.fullName ?? ord.customerName ?? 'Guest'}</p>
                          {ord.user?.email && <p className="text-xs text-slate-400">{ord.user.email}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {ord.items.map((i) => `${i.quantity}× ${i.itemNameSnapshot}`).join(', ')}
                          <p className="font-bold text-slate-900 mt-0.5">
                            {formatCurrencyMinor(ord.totalMinor, ord.currency)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold">{ord.channel}</span>
                          <p className="text-slate-500">
                            {ord.orderType} {ord.tableNumber ? `(${ord.tableNumber})` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-semibold ${
                              ord.paymentStatus === PaymentStatus.PAID
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {ord.paymentStatus}
                          </span>
                          <p className="text-[11px] text-slate-400 mt-1">{ord.paymentMethod}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={ord.status}
                            onChange={(e) => handleOrderStatusChange(ord.id, e.target.value as OrderStatus)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white font-semibold"
                          >
                            {Object.values(OrderStatus).map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          {ord.paymentStatus !== PaymentStatus.PAID && (
                            <button
                              onClick={() => handleMarkOrderPaid(ord.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-xs font-semibold hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MENU MANAGEMENT */}
          {activeTab === 'menu' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  onClick={() => setShowNewItemForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 text-white px-4 py-2 text-xs font-semibold hover:bg-orange-500"
                >
                  <Plus className="h-4 w-4" /> {showNewItemForm ? 'Close Form' : 'Add Menu Item'}
                </button>
              </div>

              {showNewItemForm && (
                <form
                  onSubmit={handleCreateMenuItem}
                  className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
                >
                  <div>
                    <label className="block font-semibold mb-1">Dish Name</label>
                    <input
                      required
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="Spicy Mutton Kottu"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Category</label>
                    <select
                      value={newItemCategoryId}
                      onChange={(e) => setNewItemCategoryId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Price (LKR)</label>
                    <input
                      required
                      type="number"
                      min="1"
                      value={newItemPriceLkr}
                      onChange={(e) => setNewItemPriceLkr(e.target.value)}
                      placeholder="1250"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Dietary Tags (comma separated)</label>
                    <input
                      value={newItemDietary}
                      onChange={(e) => setNewItemDietary(e.target.value)}
                      placeholder="halal, high-protein"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Description</label>
                    <input
                      required
                      value={newItemDesc}
                      onChange={(e) => setNewItemDesc(e.target.value)}
                      placeholder="Freshly prepared with local spices..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end border-t border-slate-100 pt-3">
                    <div className="sm:col-span-5">
                      <label className="block font-semibold mb-1">Upload Dish Image (JPG, PNG, WEBP)</label>
                      <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 cursor-pointer hover:border-orange-500 hover:bg-orange-50/40 transition">
                        <ImagePlus className="h-4 w-4 text-orange-600" />
                        <span className="font-medium text-slate-700">
                          {uploadingImage ? 'Uploading...' : 'Choose Image File'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleImageFileUpload}
                          disabled={uploadingImage}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block font-semibold mb-1">Or Paste Image URL</label>
                      <input
                        value={newItemImageUrl}
                        onChange={(e) => setNewItemImageUrl(e.target.value)}
                        placeholder="https://images.unsplash.com/..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      {newItemImageUrl ? (
                        <img
                          src={newItemImageUrl}
                          alt="Preview"
                          className="h-12 w-12 rounded-xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="h-12 w-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400">
                          Preview
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={uploadingImage}
                      className="rounded-xl bg-slate-900 text-white px-5 py-2 font-semibold hover:bg-orange-600 disabled:opacity-50"
                    >
                      Save Dish
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3">Dietary</th>
                      <th className="px-4 py-3">Availability</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {menuItems.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-medium">
                          <div className="flex items-center gap-3">
                            {m.imageUrl ? (
                              <img
                                src={m.imageUrl}
                                alt={m.name}
                                className="h-10 w-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="h-10 w-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center text-[10px] shrink-0">
                                No img
                              </div>
                            )}
                            <span>{m.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{m.categoryName}</td>
                        <td className="px-4 py-3 font-semibold">{formatCurrencyMinor(m.priceMinor, m.currency)}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{m.dietaryTags.join(', ') || '—'}</td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => handleToggleAvailability(m)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                              m.isAvailable
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {m.isAvailable ? 'Available' : 'Out of Stock'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INVENTORY */}
          {activeTab === 'inventory' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Ingredient</th>
                    <th className="px-4 py-3">Current Stock</th>
                    <th className="px-4 py-3">Reorder Level</th>
                    <th className="px-4 py-3">Alert</th>
                    <th className="px-4 py-3">Quick Restock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inventory.map((ing) => {
                    const id = String(ing.id);
                    const stock = Number(ing.stockQty ?? 0);
                    const reorder = Number(ing.reorderLevel ?? 0);
                    const low = stock <= reorder;
                    return (
                      <tr key={id}>
                        <td className="px-4 py-3 font-medium">{String(ing.name)}</td>
                        <td className="px-4 py-3">
                          {stock} {String(ing.unit)}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {reorder} {String(ing.unit)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              low ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {low ? 'Low Stock' : 'Healthy'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => handleRestock(id, 10)}
                            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold hover:bg-slate-50"
                          >
                            +10 {String(ing.unit)}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* TABLES */}
          {activeTab === 'tables' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {tables.map((t) => (
                <div key={String(t.id)} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-900">{String(t.tableNumber)}</span>
                    <span className="text-xs rounded bg-emerald-50 text-emerald-700 px-2 py-0.5">
                      {String(t.status)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">Seats: {String(t.capacity)}</p>
                  <a
                    href={String(t.qrCodeUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-600 break-all hover:underline block"
                  >
                    {String(t.qrCodeUrl)}
                  </a>
                </div>
              ))}
            </div>
          )}

          {/* AI ASSISTANT LOGS */}
          {activeTab === 'ai_logs' && (
            <div className="space-y-4">
              {aiLogs.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  No AI chatbot conversations recorded yet.
                </div>
              ) : (
                aiLogs.map((conv) => (
                  <div key={conv.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div>
                        <span className="font-bold text-sm text-slate-900">
                          {conv.user?.fullName ?? 'Guest Session'}
                        </span>
                        <span className="text-xs text-slate-400 ml-2">
                          {conv.user?.email ?? conv.id}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(conv.updatedAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {conv.toolCalls.map((tc) => (
                        <span
                          key={tc.id}
                          className="rounded-md bg-indigo-50 text-indigo-700 px-2 py-0.5 text-[11px] font-mono"
                        >
                          {tc.toolName}()
                        </span>
                      ))}
                    </div>

                    <div className="space-y-1.5 text-xs bg-slate-50 rounded-xl p-3 max-h-48 overflow-y-auto">
                      {conv.messages.map((msg) => (
                        <p key={msg.id}>
                          <span className="font-bold uppercase text-slate-500">{msg.role}: </span>
                          <span className="text-slate-800">{msg.content}</span>
                        </p>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
