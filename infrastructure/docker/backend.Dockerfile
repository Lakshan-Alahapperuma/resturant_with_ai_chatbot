FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY database ./database
COPY services/backend-api ./services/backend-api

RUN pnpm install --no-frozen-lockfile
RUN pnpm --filter @restaurant/backend-api prisma:generate
RUN pnpm --filter @restaurant/backend-api... build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app .
EXPOSE 4000
CMD ["sh", "-c", "pnpm --filter @restaurant/backend-api prisma:push && node services/backend-api/dist/main.js"]
