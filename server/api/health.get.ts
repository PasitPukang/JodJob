import { sql } from 'drizzle-orm'
import { useDb } from '../db'

// ตรวจว่าเซิร์ฟเวอร์ทำงานอยู่ และต่อฐานข้อมูลได้หรือไม่ (ไม่ส่งรายละเอียด error ออกไป)
export default defineEventHandler(async () => {
  const db = await useDb()
    .execute(sql`select 1`)
    .then(() => true)
    .catch(() => false)
  return { ok: true, db }
})
