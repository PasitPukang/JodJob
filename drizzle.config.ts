import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// drizzle-kit ไม่อ่าน .env เอง ถ้ายังไม่มี DATABASE_URL ใน environment ให้โหลดจาก .env
if (!process.env.DATABASE_URL && existsSync('.env')) {
  process.loadEnvFile('.env')
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
  dbCredentials: {
    // db:generate ไม่ต้องต่อฐานข้อมูล จึงยอมให้ว่างได้ ส่วน db:migrate จะ error เองถ้าไม่ได้ตั้งค่า
    url: process.env.DATABASE_URL ?? ''
  },
  strict: true,
  verbose: true
})
