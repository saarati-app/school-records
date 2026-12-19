# Hani central service — isolated acceptance runtime
FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends weasyprint fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node server-development/ ./server-development/
COPY --chown=node:node drafts/staff-reconciliation/absence-report-xlsx.cjs drafts/staff-reconciliation/hodoor-import.cjs drafts/staff-reconciliation/hodoor-store.cjs drafts/staff-reconciliation/hodoor-workbook-service.cjs drafts/staff-reconciliation/hodoor-xlsx.cjs drafts/staff-reconciliation/staff-evidence-contract.cjs drafts/staff-reconciliation/staff-evidence-http.cjs drafts/staff-reconciliation/staff-evidence-store.cjs drafts/staff-reconciliation/staff-reconciliation.cjs drafts/staff-reconciliation/staff-reconciliation.html drafts/staff-reconciliation/staff-reconciliation.js ./drafts/staff-reconciliation/
COPY --chown=node:node hani-*.html hani-*.js owner-project.html owner-project.js hani-v6-catalog.json ink496.js ./
COPY --chown=node:node templates-v6/ ./templates-v6/
COPY --chown=node:node templates4985/ ./templates4985/
USER node
ENV NODE_ENV=production
EXPOSE 8443
CMD ["node","server-development/start.cjs"]
