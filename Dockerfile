# Hani central service — isolated acceptance runtime
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node server-development/ ./server-development/
COPY --chown=node:node hani-*.html hani-*.js hani-v6-catalog.json ink496.js ./
COPY --chown=node:node templates-v6/ ./templates-v6/
COPY --chown=node:node templates4985/ ./templates4985/
USER node
ENV NODE_ENV=production
EXPOSE 8443
CMD ["node","server-development/start.cjs"]
