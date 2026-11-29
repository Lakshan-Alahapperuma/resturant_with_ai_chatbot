# Restaurant Management & AI-Powered Food Ordering System

Full-stack monorepo implementing a centralized modular-monolith restaurant backend (`NestJS` + `Prisma` + `PostgreSQL` + `Socket.IO`), a transactional AI ordering service (`FastAPI` + tool-calling agent), shared TypeScript packages, and dedicated interfaces for Customers, Kitchen Staff (KDS), Restaurant Administrators, and Mobile (Expo / React Native).

## Architecture Overview

```
restaurant-platform/
├── apps/
│   ├── customer-web/      # Next.js customer storefront + AI ordering assistant (port 3000)
│   ├── admin-web/         # Next.js administration portal (port 3001)
│   ├── kitchen-display/   # Next.js real-time Kitchen Display System (port 3002)
│   └── mobile-app/        # Expo React Native customer & QR ordering app
├── services/
│   ├── backend-api/       # NestJS modular monolith + Swagger + Socket.IO (port 4000)
│   └── ai-agent/          # FastAPI conversational AI ordering agent (port 8000)
├── packages/
│   ├── shared-types/      # Domain DTOs, enums, and LKR currency formatting
│   ├── validation/        # Shared Zod schemas
│   ├── api-client/        # Typed REST client with shared cart session headers
│   └── design-tokens/     # Shared visual tokens
└── database/
    ├── schema.prisma      # PostgreSQL schema (minor-unit integers, snapshots, idempotency)
    └── seeds/seed.ts      # Saffron & Flame Kitchen sample data (LKR prices, tables, inventory)
```

## Quick Start (Local)

1. Copy `.env.example` to `.env` and ensure PostgreSQL is running (`restaurant_platform` database).
2. Install dependencies & initialize database:
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:push
   pnpm db:seed
   ```
3. Start the Python AI agent:
   ```bash
   cd services/ai-agent
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
4. Start the Node/Next.js apps and backend:
   ```bash
   pnpm dev
   ```

## Demo Accounts (Seeded)
- **Admin:** `admin@saffronkitchen.lk` / `Admin123!`
- **Kitchen Staff:** `kitchen@saffronkitchen.lk` / `Kitchen123!`
- **Customer:** `customer@example.com` / `Customer123!`
- **Coupon:** `WELCOME10` (10% off orders >= LKR 1,000)
