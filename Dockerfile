# Self-hosting
FROM node:22-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 ONNXRUNTIME_NODE_INSTALL=skip
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
# The AI models have their own layer: they are only fetched again when this list changes
COPY scripts/get-models.mjs scripts/
RUN node scripts/get-models.mjs
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node_modules/.bin/next", "start"]
