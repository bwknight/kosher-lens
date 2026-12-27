FROM node:24-slim AS build
WORKDIR /app
COPY server/package.json server/package-lock.json server/
COPY admin/package.json admin/package-lock.json admin/
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix server && npm ci --prefix admin && npm ci --prefix web
COPY server server
COPY admin admin
COPY web web
RUN npm run build --prefix server && npm run build --prefix admin && npm run build --prefix web && npm prune --omit=dev --prefix server

FROM node:24-slim
ENV NODE_ENV=production DATA_DIR=/data
WORKDIR /app/server
COPY --from=build /app/server/package.json ./
COPY --from=build /app/server/node_modules node_modules
COPY --from=build /app/server/dist dist
COPY --from=build /app/server/migrations migrations
COPY --from=build /app/admin/dist ../admin/dist
COPY --from=build /app/web/dist ../web/dist
CMD ["node", "dist/main.js"]
