FROM node:24-slim AS build
WORKDIR /app
COPY frontend/package*.json frontend/
COPY backend/package*.json backend/
RUN npm --prefix frontend ci
RUN npm --prefix backend ci
COPY frontend frontend
COPY backend backend
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
RUN test -n "$VITE_FIREBASE_APP_ID" && test -n "$VITE_FIREBASE_API_KEY" && test -n "$VITE_FIREBASE_AUTH_DOMAIN" && test -n "$VITE_FIREBASE_PROJECT_ID"
RUN npm --prefix frontend run build
RUN npm --prefix backend run build
RUN npm --prefix backend prune --omit=dev
FROM node:24-slim
WORKDIR /app
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/package.json backend/package.json
COPY --from=build /app/backend/node_modules backend/node_modules
COPY --from=build /app/frontend/dist web
COPY prompts prompts
ENV NODE_ENV=production WEB_DIST=/app/web AUTH_MODE=firebase DATA_ADAPTER=firebase PORT=8080
USER node
CMD ["node","backend/dist/server.js"]
