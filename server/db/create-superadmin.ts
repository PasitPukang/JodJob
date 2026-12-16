// สร้างซูเปอร์แอดมินคนแรก (SYS-1) รันบนเซิร์ฟเวอร์เท่านั้น ไม่มีหน้าเว็บหรือ API ให้สมัคร
// dev:        npm run db:create-superadmin -- <email> "<ชื่อ>"
// production: node .output/server/create-superadmin.mjs <email> "<ชื่อ>" (build ด้วย npm run build:superadmin)
// สร้างได้ครั้งเดียว: มีบัญชี superadmin อยู่แล้วจะไม่ทำอะไร คนต่อไปให้ซูเปอร์แอดมินเปลี่ยน role ผ่านหน้าเว็บ
import { existsSync } from 'node:fs'
import { adminCreateSchema } from '../../shared/schemas/user-admin'
import { createFirstSuperadmin } from '../services/users-admin'
import { createDb } from './index'

// ค่าที่ตั้งใน environment อยู่แล้วจะไม่ถูกทับ
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const [email, name] = process.argv.slice(2)
  const parsed = adminCreateSchema.safeParse({ email, name })
  if (!parsed.success) {
    throw new Error(
      `วิธีใช้: create-superadmin <email> "<ชื่อ>" (${parsed.error.issues.map((i) => i.message).join(', ')})`
    )
  }

  const { db, client } = createDb(url, { max: 1, connect_timeout: 10 })
  try {
    const result = await createFirstSuperadmin(db, parsed.data)
    if (result.kind === 'exists') throw new Error('มีซูเปอร์แอดมินในระบบแล้ว ไม่ได้สร้างเพิ่ม')
    if (result.kind === 'email_taken') throw new Error('อีเมลนี้ถูกใช้แล้ว')
    // รหัสเริ่มต้นแสดงครั้งเดียวบน terminal ของคนรันเท่านั้น ต้องเปลี่ยนตอนล็อกอินครั้งแรก
    console.log(`สร้างซูเปอร์แอดมิน ${parsed.data.email} แล้ว`)
    console.log(`รหัสผ่านเริ่มต้น (แสดงครั้งเดียว): ${result.password}`)
  } finally {
    await client.end()
  }
}

main().catch((error: unknown) => {
  // ไม่พิมพ์ stack/URL เพื่อกันรหัสผ่านฐานข้อมูลหลุดลง log
  console.error('สร้างซูเปอร์แอดมินไม่สำเร็จ:', error instanceof Error ? error.message : 'unknown error')
  process.exitCode = 1
})
