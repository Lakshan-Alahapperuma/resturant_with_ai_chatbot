FROM node:22-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.4.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY database ./database
COPY services/backend-api ./services/backend-api

ENV CI=true
RUN pnpm install --no-frozen-lockfile
RUN pnpm --filter @restaurant/backend-api prisma:generate
RUN pnpm --filter @restaurant/backend-api... build

FROM node:22-slim
WORKDIR /app
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app .

ENV NODE_ENV=production
EXPOSE 4000
CMD ["sh", "-c", "./node_modules/.bin/prisma db push --schema=database/schema.prisma --skip-generate && node services/backend-api/dist/src/main.js"]
