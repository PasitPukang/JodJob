# syntax=docker/dockerfile:1

# ---------- base: ติดตั้ง dependency ----------
FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------- dev: ใช้กับ docker compose (live reload) ----------
FROM base AS dev
ENV NODE_ENV=development
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---------- build: สร้าง .output ----------
FROM base AS build
COPY . .
RUN npm run build && npm run build:migrate && npm run build:superadmin

# ---------- production: รันเฉพาะผลลัพธ์ที่ build แล้ว ----------
FROM node:22-alpine AS production
# LibreOffice (แปลง .docx เป็น PDF ของ RPT-2) + ฟอนต์ไทยสำรอง Noto Sans Thai + DejaVu สำหรับตัวละติน
# ชื่อแพ็กเกจของ Alpine 3.2x (repo community) ถ้า build ไม่ผ่านให้เช็กชื่อที่ pkgs.alpinelinux.org
RUN apk add --no-cache libreoffice-writer font-noto-thai font-dejavu fontconfig
# ฟอนต์ TH Sarabun New ไม่อยู่ใน Git: วาง THSarabunNew*.ttf ใน docker/fonts/ ก่อน build (ดู docker/fonts/README.md)
# ถ้าไม่มี build ยังผ่าน แต่ PDF จะใช้ Noto Sans Thai แทน (ขนาดตัวอักษรไม่ตรงกับ Word)
COPY docker/fonts/ /usr/share/fonts/thsarabun/
RUN fc-cache -f
WORKDIR /app
ENV NODE_ENV=production \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000
COPY --from=build /app/.output ./.output
COPY --from=build /app/server/db/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
