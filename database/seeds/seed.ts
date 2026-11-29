import { PrismaClient, UserRole, OrderType, OrderChannel, OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Restaurant Management & AI Ordering database...');

  const restaurant = await prisma.restaurant.upsert({
    where: { slug: 'saffron-kitchen-colombo' },
    update: {},
    create: {
      name: 'Saffron & Flame Kitchen',
      slug: 'saffron-kitchen-colombo',
      currency: 'LKR',
      taxRateBps: 0,
      serviceBps: 0,
    },
  });

  const branch = await prisma.branch.upsert({
    where: { code: 'CMB-01' },
    update: {},
    create: {
      restaurantId: restaurant.id,
      name: 'Colombo Flagship',
      code: 'CMB-01',
      address: '42 Galle Road, Colombo 03',
      phone: '+94 11 234 5678',
    },
  });

  // Users (admin, kitchen, customer)
  const adminPassword = await argon2.hash('Admin123!');
  const staffPassword = await argon2.hash('Kitchen123!');
  const customerPassword = await argon2.hash('Customer123!');

  await prisma.user.upsert({
    where: { email: 'admin@saffronkitchen.lk' },
    update: {},
    create: {
      email: 'admin@saffronkitchen.lk',
      passwordHash: adminPassword,
      fullName: 'Kasun Perera (Admin)',
      phone: '+94 77 100 0001',
      role: UserRole.ADMIN,
    },
  });

  await prisma.user.upsert({
    where: { email: 'kitchen@saffronkitchen.lk' },
    update: {},
    create: {
      email: 'kitchen@saffronkitchen.lk',
      passwordHash: staffPassword,
      fullName: 'Nimal Silva (Head Chef)',
      phone: '+94 77 100 0002',
      role: UserRole.KITCHEN,
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: 'customer@example.com' },
    update: {},
    create: {
      email: 'customer@example.com',
      passwordHash: customerPassword,
      fullName: 'Amaya Fernando',
      phone: '+94 77 555 1234',
      role: UserRole.CUSTOMER,
      dietaryPrefs: ['halal'],
    },
  });

  // Categories
  const categoryData = [
    { name: 'Rice & Bowls', slug: 'rice-bowls', sortOrder: 1 },
    { name: 'Burgers', slug: 'burgers', sortOrder: 2 },
    { name: 'Wood-Fired Pizza', slug: 'pizza', sortOrder: 3 },
    { name: 'Pasta', slug: 'pasta', sortOrder: 4 },
    { name: 'Beverages', slug: 'beverages', sortOrder: 5 },
  ];

  const categories: Record<string, string> = {};
  for (const cat of categoryData) {
    const record = await prisma.category.upsert({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug: cat.slug } },
      update: { name: cat.name, sortOrder: cat.sortOrder },
      create: { restaurantId: restaurant.id, ...cat },
    });
    categories[cat.slug] = record.id;
  }

  // Modifier Groups
  const existingGroups = await prisma.modifierGroup.findMany({ where: { restaurantId: restaurant.id } });
  let sizeGroup = existingGroups.find((g) => g.name === 'Portion Size');
  let toppingsGroup = existingGroups.find((g) => g.name === 'Extra Toppings');
  let spiceGroup = existingGroups.find((g) => g.name === 'Spice Level');

  if (!sizeGroup) {
    sizeGroup = await prisma.modifierGroup.create({
      data: {
        restaurantId: restaurant.id,
        name: 'Portion Size',
        isRequired: false,
        minSelect: 0,
        maxSelect: 1,
        options: {
          create: [
            { name: 'Regular', priceMinor: 0 },
            { name: 'Large', priceMinor: 35000 },
          ],
        },
      },
    });
  }

  if (!toppingsGroup) {
    toppingsGroup = await prisma.modifierGroup.create({
      data: {
        restaurantId: restaurant.id,
        name: 'Extra Toppings',
        isRequired: false,
        minSelect: 0,
        maxSelect: 3,
        options: {
          create: [
            { name: 'Extra cheese', priceMinor: 10000 },
            { name: 'Fried egg', priceMinor: 12000 },
            { name: 'Crispy bacon', priceMinor: 25000 },
          ],
        },
      },
    });
  }

  if (!spiceGroup) {
    spiceGroup = await prisma.modifierGroup.create({
      data: {
        restaurantId: restaurant.id,
        name: 'Spice Level',
        isRequired: false,
        minSelect: 0,
        maxSelect: 1,
        options: {
          create: [
            { name: 'Mild', priceMinor: 0 },
            { name: 'Medium', priceMinor: 0 },
            { name: 'Extra spicy', priceMinor: 0 },
          ],
        },
      },
    });
  }

  // Menu Items (prices in minor units: LKR 850 = 85000)
  const itemsSeed = [
    {
      slug: 'chicken-fried-rice',
      name: 'Chicken Fried Rice',
      categorySlug: 'rice-bowls',
      description: 'Wok-tossed basmati rice with roasted chicken, spring onions, egg, and house chili paste.',
      priceMinor: 85000,
      imageUrl: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=800&auto=format&fit=crop',
      dietaryTags: ['halal', 'high-protein'],
      allergens: ['egg', 'soy'],
      spiceLevel: 2,
      prepTimeMinutes: 14,
      isFeatured: true,
      groups: [sizeGroup.id, toppingsGroup.id, spiceGroup.id],
    },
    {
      slug: 'chicken-burger',
      name: 'Chicken Burger',
      categorySlug: 'burgers',
      description: 'Crispy spiced chicken fillet, cheddar melt, lettuce, pickles, and signature garlic aioli on a brioche bun.',
      priceMinor: 75000,
      imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&auto=format&fit=crop',
      dietaryTags: ['halal'],
      allergens: ['gluten', 'dairy', 'egg'],
      spiceLevel: 1,
      prepTimeMinutes: 12,
      isFeatured: true,
      groups: [toppingsGroup.id, spiceGroup.id],
    },
    {
      slug: 'chicken-pizza',
      name: 'Chicken Pizza',
      categorySlug: 'pizza',
      description: 'Stone-baked crust topped with tandoori chicken, mozzarella, bell peppers, and caramelized onions.',
      priceMinor: 165000,
      imageUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=800&auto=format&fit=crop',
      dietaryTags: ['halal'],
      allergens: ['gluten', 'dairy'],
      spiceLevel: 2,
      prepTimeMinutes: 18,
      isFeatured: true,
      groups: [sizeGroup.id, toppingsGroup.id, spiceGroup.id],
    },
    {
      slug: 'creamy-alfredo-pasta',
      name: 'Creamy Alfredo Pasta',
      categorySlug: 'pasta',
      description: 'Fettuccine tossed in parmesan garlic cream sauce with herbs and grilled mushrooms.',
      priceMinor: 115000,
      imageUrl: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=800&auto=format&fit=crop',
      dietaryTags: ['vegetarian'],
      allergens: ['gluten', 'dairy'],
      spiceLevel: 1,
      prepTimeMinutes: 15,
      isFeatured: false,
      groups: [toppingsGroup.id, spiceGroup.id],
    },
    {
      slug: 'vegan-buddha-bowl',
      name: 'Spiced Chickpea & Quinoa Bowl',
      categorySlug: 'rice-bowls',
      description: 'Roasted chickpeas, tri-color quinoa, avocado, pickled cabbage, and tahini citrus dressing.',
      priceMinor: 92000,
      imageUrl: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&auto=format&fit=crop',
      dietaryTags: ['vegan', 'vegetarian', 'gluten-free'],
      allergens: ['sesame'],
      spiceLevel: 1,
      prepTimeMinutes: 10,
      isFeatured: false,
      groups: [spiceGroup.id],
    },
    {
      slug: 'passionfruit-iced-tea',
      name: 'Ceylon Passionfruit Iced Tea',
      categorySlug: 'beverages',
      description: 'Freshly brewed Ceylon black tea shaken with local passionfruit pulp and mint.',
      priceMinor: 42000,
      imageUrl: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=800&auto=format&fit=crop',
      dietaryTags: ['vegan', 'gluten-free'],
      allergens: [],
      spiceLevel: 0,
      prepTimeMinutes: 4,
      isFeatured: false,
      groups: [],
    },
  ];

  const todayStr = new Date().toISOString().slice(0, 10);
  const dailyMenu = await prisma.dailyMenu.upsert({
    where: { branchId_menuDate: { branchId: branch.id, menuDate: todayStr } },
    update: { isActive: true },
    create: { branchId: branch.id, menuDate: todayStr, isActive: true },
  });

  const seededItems: Record<string, string> = {};
  for (const item of itemsSeed) {
    const created = await prisma.menuItem.upsert({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug: item.slug } },
      update: {
        priceMinor: item.priceMinor,
        description: item.description,
        imageUrl: item.imageUrl,
        isAvailable: true,
      },
      create: {
        restaurantId: restaurant.id,
        categoryId: categories[item.categorySlug],
        name: item.name,
        slug: item.slug,
        description: item.description,
        priceMinor: item.priceMinor,
        currency: 'LKR',
        imageUrl: item.imageUrl,
        dietaryTags: item.dietaryTags,
        allergens: item.allergens,
        spiceLevel: item.spiceLevel,
        prepTimeMinutes: item.prepTimeMinutes,
        isFeatured: item.isFeatured,
        isAvailable: true,
      },
    });
    seededItems[item.slug] = created.id;

    for (let idx = 0; idx < item.groups.length; idx++) {
      await prisma.itemModifierGroup.upsert({
        where: {
          menuItemId_modifierGroupId: {
            menuItemId: created.id,
            modifierGroupId: item.groups[idx],
          },
        },
        update: { sortOrder: idx },
        create: {
          menuItemId: created.id,
          modifierGroupId: item.groups[idx],
          sortOrder: idx,
        },
      });
    }

    await prisma.dailyMenuItem.upsert({
      where: {
        dailyMenuId_menuItemId: {
          dailyMenuId: dailyMenu.id,
          menuItemId: created.id,
        },
      },
      update: { isAvailable: true, remainingQty: 50 },
      create: {
        dailyMenuId: dailyMenu.id,
        menuItemId: created.id,
        isAvailable: true,
        remainingQty: 50,
      },
    });
  }

  // Coupon
  await prisma.coupon.upsert({
    where: { code: 'WELCOME10' },
    update: { isActive: true },
    create: {
      restaurantId: restaurant.id,
      code: 'WELCOME10',
      discountPct: 10,
      minOrderMinor: 100000,
      isActive: true,
    },
  });

  // Tables
  for (let n = 1; n <= 8; n++) {
    const num = `T-${String(n).padStart(2, '0')}`;
    await prisma.restaurantTable.upsert({
      where: { branchId_tableNumber: { branchId: branch.id, tableNumber: num } },
      update: {},
      create: {
        branchId: branch.id,
        tableNumber: num,
        capacity: n <= 4 ? 4 : 6,
        qrCodeUrl: `http://localhost:3000/?table=${num}`,
        status: 'AVAILABLE',
      },
    });
  }

  // Inventory ingredients
  const existingIngredients = await prisma.ingredient.findMany({ where: { branchId: branch.id } });
  if (existingIngredients.length === 0) {
    await prisma.ingredient.createMany({
      data: [
        { branchId: branch.id, name: 'Basmati Rice', unit: 'kg', stockQty: 42, reorderLevel: 10 },
        { branchId: branch.id, name: 'Chicken Breast', unit: 'kg', stockQty: 28, reorderLevel: 8 },
        { branchId: branch.id, name: 'Mozzarella Cheese', unit: 'kg', stockQty: 6.5, reorderLevel: 8 },
        { branchId: branch.id, name: 'Brioche Buns', unit: 'pcs', stockQty: 80, reorderLevel: 20 },
        { branchId: branch.id, name: 'Fettuccine Pasta', unit: 'kg', stockQty: 15, reorderLevel: 5 },
      ],
    });
  }

  // Sample KDS orders if none exist
  const orderCount = await prisma.order.count();
  if (orderCount === 0) {
    await prisma.order.create({
      data: {
        orderNumber: '#1041',
        branchId: branch.id,
        userId: customer.id,
        orderType: OrderType.DINE_IN,
        channel: OrderChannel.AI_CHAT,
        status: OrderStatus.NEW,
        paymentStatus: PaymentStatus.UNPAID,
        paymentMethod: PaymentMethod.COUNTER,
        tableNumber: 'T-03',
        customerName: 'Amaya Fernando',
        subtotalMinor: 85000,
        totalMinor: 85000,
        items: {
          create: {
            menuItemId: seededItems['chicken-burger'],
            itemNameSnapshot: 'Chicken Burger',
            quantity: 1,
            unitPriceMinor: 75000,
            lineTotalMinor: 85000,
            specialInstructions: 'No onions',
            modifiers: {
              create: [{ nameSnapshot: 'Extra cheese', priceMinorSnapshot: 10000 }],
            },
          },
        },
        statusHistory: {
          create: [{ status: OrderStatus.NEW, note: 'Placed via AI Assistant' }],
        },
      },
    });

    await prisma.order.create({
      data: {
        orderNumber: '#1040',
        branchId: branch.id,
        orderType: OrderType.TAKEAWAY,
        channel: OrderChannel.WEB,
        status: OrderStatus.PREPARING,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.ONLINE_CARD,
        customerName: 'Dilshan Jayawardena',
        subtotalMinor: 210000,
        totalMinor: 210000,
        items: {
          create: {
            menuItemId: seededItems['chicken-pizza'],
            itemNameSnapshot: 'Chicken Pizza',
            quantity: 1,
            unitPriceMinor: 165000,
            lineTotalMinor: 210000,
            modifiers: {
              create: [
                { nameSnapshot: 'Large', priceMinorSnapshot: 35000 },
                { nameSnapshot: 'Extra cheese', priceMinorSnapshot: 10000 },
              ],
            },
          },
        },
        statusHistory: {
          create: [
            { status: OrderStatus.NEW, note: 'Order confirmed' },
            { status: OrderStatus.PREPARING, note: 'Started by kitchen' },
          ],
        },
      },
    });

    await prisma.order.create({
      data: {
        orderNumber: '#1039',
        branchId: branch.id,
        orderType: OrderType.TAKEAWAY,
        channel: OrderChannel.MOBILE,
        status: OrderStatus.READY,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.ONLINE_CARD,
        customerName: 'Sahan Bandara',
        subtotalMinor: 115000,
        totalMinor: 115000,
        items: {
          create: {
            menuItemId: seededItems['creamy-alfredo-pasta'],
            itemNameSnapshot: 'Creamy Alfredo Pasta',
            quantity: 1,
            unitPriceMinor: 115000,
            lineTotalMinor: 115000,
          },
        },
        statusHistory: {
          create: [
            { status: OrderStatus.NEW, note: 'Order confirmed' },
            { status: OrderStatus.PREPARING, note: 'In progress' },
            { status: OrderStatus.READY, note: 'Ready for pickup' },
          ],
        },
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
