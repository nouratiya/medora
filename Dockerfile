FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY backend ./backend
COPY shared ./shared
COPY frontend ./frontend
USER node
CMD ["node", "backend/index.js"]
