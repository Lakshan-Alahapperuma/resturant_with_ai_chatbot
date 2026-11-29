import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RestaurantApiClient } from '@restaurant/api-client';
import { colors, radii, spacing } from '@restaurant/design-tokens';
import {
  formatCurrencyMinor,
  OrderChannel,
  OrderType,
  PaymentMethod,
  type CartSummaryDto,
  type MenuItemDto,
} from '@restaurant/shared-types';

const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

let mobileSessionToken: string | null = null;

const mobileClient = new RestaurantApiClient({
  baseUrl: API_BASE,
  getCartSession: () => mobileSessionToken,
  setCartSession: (token) => {
    mobileSessionToken = token;
  },
});

export default function App() {
  const [tab, setTab] = useState<'menu' | 'ai' | 'cart'>('menu');
  const [menu, setMenu] = useState<MenuItemDto[]>([]);
  const [cart, setCart] = useState<CartSummaryDto | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReplies, setAiReplies] = useState<string[]>([
    'Hi! Tell me what you feel like eating or scan a table QR code.',
  ]);
  const [tableCode, setTableCode] = useState('T-03');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([mobileClient.getTodayMenu(), mobileClient.getCart()])
      .then(([today, c]) => {
        setMenu(today.items);
        setCart(c);
      })
      .catch(() => setNotice('Start backend-api on port 4000 to load live menu.'));
  }, []);

  async function addQuickItem(item: MenuItemDto) {
    const updated = await mobileClient.addToCart({ menuItemId: item.id, quantity: 1 });
    setCart(updated);
    setNotice(`Added ${item.name} to cart`);
  }

  async function askAi() {
    if (!aiPrompt.trim()) return;
    const text = aiPrompt.trim();
    setAiPrompt('');
    setAiReplies((prev) => [...prev, `You: ${text}`]);
    const res = await mobileClient.sendAiMessage({ message: text, orderType: OrderType.DINE_IN });
    if (res.cart) setCart(res.cart);
    setAiReplies((prev) => [...prev, `AI: ${res.reply}`]);
  }

  async function placeQrOrder() {
    const order = await mobileClient.createOrder({
      orderType: OrderType.DINE_IN,
      channel: OrderChannel.QR_TABLE,
      paymentMethod: PaymentMethod.COUNTER,
      tableNumber: tableCode,
    });
    const freshCart = await mobileClient.getCart();
    setCart(freshCart);
    setNotice(`Order ${order.orderNumber} sent to kitchen for Table ${tableCode}`);
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Saffron & Flame Mobile</Text>
        <Text style={styles.subtitle}>QR Table: {tableCode}</Text>
      </View>

      {notice && <Text style={styles.notice}>{notice}</Text>}

      <View style={styles.tabs}>
        {(['menu', 'ai', 'cart'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'menu' ? 'Menu' : t === 'ai' ? 'AI Assistant' : `Cart (${cart?.items.length ?? 0})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={styles.body}>
        {tab === 'menu' &&
          menu.map((item) => (
            <View key={item.id} style={styles.card}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardDesc}>{item.description}</Text>
              <View style={styles.row}>
                <Text style={styles.price}>{formatCurrencyMinor(item.priceMinor, item.currency)}</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => addQuickItem(item)}>
                  <Text style={styles.primaryBtnText}>Add</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}

        {tab === 'ai' && (
          <View style={styles.card}>
            {aiReplies.map((msg, idx) => (
              <Text key={idx} style={styles.chatLine}>
                {msg}
              </Text>
            ))}
            <View style={styles.row}>
              <TextInput
                value={aiPrompt}
                onChangeText={setAiPrompt}
                placeholder="Order naturally..."
                style={styles.input}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={askAi}>
                <Text style={styles.primaryBtnText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {tab === 'cart' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Table QR Checkout</Text>
            <TextInput
              value={tableCode}
              onChangeText={setTableCode}
              placeholder="Table number (e.g. T-03)"
              style={styles.input}
            />
            {cart?.items.map((ci) => (
              <Text key={ci.id} style={styles.chatLine}>
                {ci.quantity} × {ci.name} — {formatCurrencyMinor(ci.lineTotalMinor)}
              </Text>
            ))}
            <Text style={styles.price}>Total: {formatCurrencyMinor(cart?.totalMinor ?? 0)}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={placeQrOrder}>
              <Text style={styles.primaryBtnText}>Place QR Order</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.background },
  header: { padding: spacing.md, backgroundColor: colors.brand.secondary },
  title: { color: colors.text.inverse, fontSize: 18, fontWeight: '700' },
  subtitle: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  notice: { backgroundColor: '#FEF3C7', color: '#92400E', padding: spacing.sm, fontSize: 12 },
  tabs: { flexDirection: 'row', padding: spacing.sm, gap: spacing.sm },
  tabBtn: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface.card,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: colors.brand.primary },
  tabText: { fontWeight: '600', color: colors.text.primary },
  tabTextActive: { color: colors.text.inverse },
  body: { padding: spacing.md },
  card: {
    backgroundColor: colors.surface.card,
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  cardDesc: { fontSize: 12, color: colors.text.secondary, marginVertical: 4 },
  price: { fontSize: 15, fontWeight: '700', color: colors.brand.primary },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 },
  primaryBtn: {
    backgroundColor: colors.brand.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
  },
  primaryBtnText: { color: colors.text.inverse, fontWeight: '700', fontSize: 13 },
  chatLine: { fontSize: 13, color: colors.text.primary, marginBottom: 6 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginVertical: 6,
  },
});
