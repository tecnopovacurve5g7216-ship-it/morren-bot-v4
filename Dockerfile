FROM node:20-slim

# Install fonts for crisp SVG -> WebP (.brat sticker) rendering, ffmpeg for media, and git for npm dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fontconfig \
    fonts-dejavu-core \
    fonts-liberation \
    ffmpeg \
    git \
    && fc-cache -fv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first for faster layer caching
COPY package*.json ./
RUN npm install --omit=dev

# Copy bot source code
COPY . .

# Automatically organize files if uploaded flat to GitHub root on mobile
RUN mkdir -p src/commands public auth_info data tmp && \
    for f in bot.js brat.js menu.js prayer.js registry.js store.js; do \
      [ -f "$f" ] && mv -f "$f" src/ || true; \
    done && \
    for f in game.js group.js main.js minecraft.js owner.js sticker_fun.js tools.js; do \
      [ -f "$f" ] && mv -f "$f" src/commands/ || true; \
    done && \
    for f in index.html menu.jpg; do [ -f "$f" ] && mv -f "$f" public/ || true; done

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
