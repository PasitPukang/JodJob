import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

// รัน migration ด้วย node ล้วน ๆ (bundle เป็น .output/migrate.mjs) ใช้ใน production image ที่ไม่มี drizzle-kit
// ตำแหน่งโฟลเดอร์ migration: MIGRATIONS_DIR (ค่าเริ่มต้น ./migrations ซึ่ง Dockerfile คัดลอกไว้ให้)
async function main() {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL is not set')
  }
  const folder = process.env.MIGRATIONS_DIR ?? 'migrations'
  // พิมพ์เฉพาะ host ห้ามพิมพ์ URL เต็ม (มีรหัสผ่าน)
  console.log(`กำลังรัน migration ที่ ${new URL(url).host}`)
  const client = postgres(url, { max: 1, connect_timeout: 10 })
  try {
    await migrate(drizzle(client), { migrationsFolder: folder })
    console.log('migration เสร็จ')
  } finally {
    await client.end()
  }
}

main().catch((error: unknown) => {
  // ไม่พิมพ์ stack/URL เพื่อกันรหัสผ่านหลุดลง log
  console.error('migration ล้มเหลว:', error instanceof Error ? error.message : 'unknown error')
  process.exit(1)
})
