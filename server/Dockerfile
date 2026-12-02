FROM node:22-alpine

WORKDIR /app

COPY server/package.json ./
RUN npm install --production

COPY server/ ./

EXPOSE 8081

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8081/api/health >/dev/null || exit 1

CMD ["node", "server.js"]
