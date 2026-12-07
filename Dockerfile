# Multi-stage: TS build inside docker (native arch, locked deps via pnpm).
FROM node:26-alpine AS builder
WORKDIR /build
RUN npm install -g pnpm@12
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3091
RUN npm install -g pnpm@12
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --ignore-scripts
COPY --from=builder /build/dist ./dist
COPY LICENSE NOTICE ./
# Run as the unprivileged user that ships with the node image.
USER node
EXPOSE 3091
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3091)+'/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
