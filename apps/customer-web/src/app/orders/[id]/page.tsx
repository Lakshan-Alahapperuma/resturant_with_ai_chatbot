'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { io } from 'socket.io-client';
import { resolveWsBaseUrl } from '@restaurant/api-client';
import { formatCurrencyMinor, OrderStatus, PaymentStatus, type OrderDto } from '@restaurant/shared-types';
import { apiClient } from '../../../lib/api';

const STEPS = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.NEW,
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.COMPLETED,
];

export default function OrderTrackingPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.id) return;
    apiClient.getOrder(params.id).then(setOrder).catch((e) => setError(e.message));

    const wsUrl = resolveWsBaseUrl(process.env.NEXT_PUBLIC_WS_URL);
    const socket = io(`${wsUrl}/kitchen`);
    socket.on('order:updated', (updated: OrderDto) => {
      if (updated.id === params.id) {
        setOrder(updated);
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [params?.id]);

  async function completeSandboxPayment() {
    if (!order) return;
    await apiClient.simulatePaymentWebhook(order.id, 'PAID');
    const refreshed = await apiClient.getOrder(order.id);
    setOrder(refreshed);
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto p-8 text-center">
        <p className="text-red-600 font-medium">{error}</p>
        <Link href="/" className="text-sm underline mt-3 inline-block">
          Back to Menu
        </Link>
      </div>
    );
  }

  if (!order) {
    return <div className="max-w-xl mx-auto p-8 text-center text-sm text-stone-500">Loading order status...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900">Order {order.orderNumber}</h1>
          <p className="text-xs sm:text-sm text-stone-500">
            {order.orderType} · Channel: {order.channel} · Payment: {order.paymentStatus}
          </p>
        </div>
        <Link href="/" className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium bg-white">
          ← Back to Menu
        </Link>
      </div>

      {order.paymentStatus !== PaymentStatus.PAID && order.paymentMethod === 'ONLINE_CARD' && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-900">Online Payment Pending</p>
            <p className="text-xs text-amber-700">Simulate PayHere Sandbox webhook confirmation to send this order to KDS.</p>
          </div>
          <button
            onClick={completeSandboxPayment}
            className="rounded-xl bg-brand-primary text-white px-4 py-2 text-xs font-semibold shrink-0"
          >
            Simulate Paid Webhook
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-stone-800">Live Preparation Progress</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
          {STEPS.map((step) => {
            const activeIdx = STEPS.indexOf(order.status);
            const idx = STEPS.indexOf(step);
            const reached = idx <= activeIdx;
            return (
              <div key={step} className="space-y-1">
                <div className={`h-2 rounded-full ${reached ? 'bg-brand-primary' : 'bg-stone-200'}`} />
                <p className={`text-[10px] font-semibold ${reached ? 'text-stone-900' : 'text-stone-400'}`}>
                  {step.replace('_', ' ')}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
        <h2 className="text-sm font-bold text-stone-800">Order Items</h2>
        {order.items.map((item) => (
          <div key={item.id} className="flex justify-between text-sm border-b border-stone-100 pb-2">
            <div>
              <p className="font-medium">
                {item.quantity} × {item.itemNameSnapshot}
              </p>
              {item.modifiers.length > 0 && (
                <p className="text-xs text-stone-500">{item.modifiers.map((m) => m.nameSnapshot).join(', ')}</p>
              )}
              {item.specialInstructions && <p className="text-xs text-amber-700">Note: {item.specialInstructions}</p>}
            </div>
            <span className="font-semibold">{formatCurrencyMinor(item.lineTotalMinor, order.currency)}</span>
          </div>
        ))}
        <div className="flex justify-between font-bold text-base pt-2">
          <span>Total</span>
          <span>{formatCurrencyMinor(order.totalMinor, order.currency)}</span>
        </div>
      </div>
    </div>
  );
}
