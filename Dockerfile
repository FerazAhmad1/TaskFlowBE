FROM node:24-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx prisma generate
RUN npm run build

# Same image is used for both the API and the worker; docker-compose.yml
# overrides `command` per service. Migrations run at container start (not
# build time, since there's no guaranteed DB connectivity during build) via
# each service's compose `command`.
CMD ["node", "dist/server.js"]
