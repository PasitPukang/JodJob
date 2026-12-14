import { sql } from 'drizzle-orm'
import { useDb } from '../db'

// ตรวจว่าเซิร์ฟเวอร์ทำงานอยู่ และต่อฐานข้อมูลได้หรือไม่ (ไม่ส่งรายละเอียด error ออกไป)
// เรียก useDb() ใน try ด้วย เพราะถ้าไม่ได้ตั้ง DATABASE_URL จะ throw ทันที (ควรตอบ db: false ไม่ใช่ 500)
async function canReachDb(): Promise<boolean> {
  try {
    await useDb().execute(sql`select 1`)
    return true
  } catch {
    return false
  }
}

export default defineEventHandler(async () => {
  return { ok: true, db: await canReachDb() }
})
