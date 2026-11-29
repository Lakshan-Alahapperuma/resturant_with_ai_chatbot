'use client';

import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { ChefHat, Clock, CheckCircle, Flame } from 'lucide-react';
import { resolveApiBaseUrl, resolveWsBaseUrl, RestaurantApiClient } from '@restaurant/api-client';
import { OrderStatus, type OrderDto } from '@restaurant/shared-types';

const kdsClient = new RestaurantApiClient({
  baseUrl: () => resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL),
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem('rp_kds_token') : null),
});

export default function KitchenDisplayPage() {
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [hasToken, setHasToken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadOrders() {
    try {
      const list = await kdsClient.getKitchenOrders();
      setOrders(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load kitchen orders');
    }
  }

  useEffect(() => {
    setHasToken(Boolean(localStorage.getItem('rp_kds_token')));
    loadOrders();

    const wsUrl = resolveWsBaseUrl(process.env.NEXT_PUBLIC_WS_URL);
    const socket = io(`${wsUrl}/kitchen`);

    socket.on('order:created', (order: OrderDto) => {
      setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [...prev, order]));
    });

    socket.on('order:updated', (order: OrderDto) => {
      setOrders((prev) => {
        if (![OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.READY].includes(order.status)) {
          return prev.filter((o) => o.id !== order.id);
        }
        return prev.map((o) => (o.id === order.id ? order : o));
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  async function demoKitchenLogin() {
    try {
      const res = await kdsClient.login({
        email: 'kitchen@saffronkitchen.lk',
        password: 'Kitchen123!',
      });
      localStorage.setItem('rp_kds_token', res.accessToken);
      setHasToken(true);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  async function advanceOrder(orderId: string, nextStatus: OrderStatus) {
    try {
      const updated = await kdsClient.updateOrderStatus(orderId, nextStatus);
      setOrders((prev) =>
        nextStatus === OrderStatus.COMPLETED
          ? prev.filter((o) => o.id !== orderId)
          : prev.map((o) => (o.id === orderId ? updated : o)),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in as Kitchen Staff to update order status');
    }
  }

  const columns: { title: string; status: OrderStatus; badgeColor: string; nextStatus: OrderStatus; actionLabel: string }[] = [
    {
      title: 'New Orders',
      status: OrderStatus.NEW,
      badgeColor: 'bg-blue-600',
      nextStatus: OrderStatus.PREPARING,
      actionLabel: 'Start Preparing',
    },
    {
      title: 'Preparing',
      status: OrderStatus.PREPARING,
      badgeColor: 'bg-amber-600',
      nextStatus: OrderStatus.READY,
      actionLabel: 'Mark Ready',
    },
    {
      title: 'Ready for Pickup / Serve',
      status: OrderStatus.READY,
      badgeColor: 'bg-emerald-600',
      nextStatus: OrderStatus.COMPLETED,
      actionLabel: 'Complete Ticket',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-zinc-800 bg-zinc-900 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500 text-zinc-950 flex items-center justify-center shrink-0">
            <ChefHat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white">Kitchen Display System (KDS)</h1>
            <p className="text-xs text-zinc-400">Unified live queue · Web, Mobile, QR & AI Orders</p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          {!hasToken ? (
            <button
              onClick={demoKitchenLogin}
              className="rounded-lg bg-amber-500 text-zinc-950 px-3 py-1.5 text-xs font-bold hover:bg-amber-400"
            >
              Demo Kitchen Staff Sign-In
            </button>
          ) : (
            <span className="text-xs text-emerald-400 font-medium">● Staff Authenticated</span>
          )}
          <button
            onClick={loadOrders}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="bg-red-950/80 border-b border-red-800 px-4 sm:px-6 py-2 text-xs text-red-200">{error}</div>
      )}

      <main className="flex-1 p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
        {columns.map((col) => {
          const colOrders = orders.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-sm uppercase tracking-wider text-zinc-200">{col.title}</h2>
                <span className={`${col.badgeColor} text-white text-xs font-bold px-2.5 py-0.5 rounded-full`}>
                  {colOrders.length}
                </span>
              </div>

              <div className="space-y-3 flex-1">
                {colOrders.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8">No orders in this stage</p>
                ) : (
                  colOrders.map((order) => (
                    <div key={order.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-base font-bold text-white">{order.orderNumber}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            {order.channel}
                          </span>
                          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                            {order.tableNumber ? `Table ${order.tableNumber}` : order.orderType}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-zinc-800 pt-2">
                        {order.items.map((item) => (
                          <div key={item.id} className="text-sm">
                            <p className="font-semibold text-zinc-100">
                              {item.quantity} × {item.itemNameSnapshot}
                            </p>
                            {item.modifiers.length > 0 && (
                              <p className="text-xs text-amber-400">
                                {item.modifiers.map((m) => m.nameSnapshot).join(' · ')}
                              </p>
                            )}
                            {item.specialInstructions && (
                              <p className="text-xs text-rose-400 flex items-center gap-1 mt-0.5">
                                <Flame className="h-3 w-3" /> {item.specialInstructions}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
                        <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {new Date(order.createdAt).toLocaleTimeString()}
                        </span>
                        <button
                          onClick={() => advanceOrder(order.id, col.nextStatus)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white text-zinc-950 px-3 py-1.5 text-xs font-bold hover:bg-amber-400 transition"
                        >
                          <CheckCircle className="h-3.5 w-3.5" /> {col.actionLabel}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
