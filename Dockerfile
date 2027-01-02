# Hani central service — isolated acceptance runtime
FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends weasyprint fonts-noto-core poppler-utils \
 && rm -rf /var/lib/apt/lists/*
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node server-development/ ./server-development/
COPY --chown=node:node drafts/staff-reconciliation/absence-report-xlsx.cjs drafts/staff-reconciliation/hodoor-import.cjs drafts/staff-reconciliation/hodoor-store.cjs drafts/staff-reconciliation/hodoor-workbook-service.cjs drafts/staff-reconciliation/hodoor-xlsx.cjs drafts/staff-reconciliation/staff-evidence-contract.cjs drafts/staff-reconciliation/staff-evidence-http.cjs drafts/staff-reconciliation/staff-evidence-store.cjs drafts/staff-reconciliation/staff-reconciliation.cjs drafts/staff-reconciliation/staff-reconciliation.html drafts/staff-reconciliation/staff-reconciliation.js ./drafts/staff-reconciliation/
COPY --chown=node:node hani-*.html hani-*.js manzoomati.html robots.txt owner-project.html owner-project.js hani-v6-catalog.json ink496.js hani-staff-cover-identity04.png ./
COPY --chown=node:node index.html v5-central-letter.js pako49.js durable492.js foundation.js records-bridge27.js signatures37.js settings39.js workflow44.js ui49.js storage50.js records494.js builder496.js registry497.js catalog4990.js pdf4984.js sync4986.js layout4987.js operations4991.js daily4992.js review4993.js repair4995.js resume4996.js fix4997.js ready4998.js calendar5000.js boot492.js moe-logo4955.png school-icon5000.png icon.png manifest.webmanifest hani-push-manifest.webmanifest ./
COPY --chown=node:node official-guides/ ./official-guides/
COPY --chown=node:node templates-v6/ ./templates-v6/
COPY --chown=node:node templates4985/ ./templates4985/
COPY --chown=node:node template-previews/ ./template-previews/
COPY --chown=node:node v5-original/ ./v5-original/
COPY --chown=node:node drafts/staff-reconciliation/hodoor/server/*.cjs drafts/staff-reconciliation/hodoor/server/schema.sql ./drafts/staff-reconciliation/hodoor/server/
COPY --chown=node:node drafts/staff-reconciliation/hodoor/extension/period.js ./drafts/staff-reconciliation/hodoor/extension/
COPY --chown=node:node drafts/staff-reconciliation/hodoor/portal/ ./drafts/staff-reconciliation/hodoor/portal/
COPY --chown=node:node clean-v5/ ./clean-v5/
RUN node server-development/render-approved-template-pages.cjs
USER node
ENV NODE_ENV=production
EXPOSE 8443
CMD ["node","server-development/start.cjs"]
