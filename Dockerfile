# One image holding the website and the API. Built by Google Cloud Build.
# npm 11 is used because npm 10.9 can crash while installing this project.

FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npx -y npm@11 ci
COPY web/ ./
RUN npm run build

FROM node:22-slim AS api
WORKDIR /api
COPY api/package.json api/package-lock.json ./
RUN npx -y npm@11 ci
COPY api/ ./
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production WEB_DIR=/app/web
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN npx -y npm@11 ci --omit=dev
COPY --from=api /api/dist ./dist
COPY --from=web /web/dist/web/browser ./web
USER node
CMD ["node", "dist/main.js"]
