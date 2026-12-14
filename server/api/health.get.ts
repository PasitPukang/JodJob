import { sql } from 'drizzle-orm'
import { useDb } from '../db'

// ตรวจว่าเซิร์ฟเวอร์ทำงานอยู่ และต่อฐานข้อมูลได้หรือไม่ (ไม่ส่งรายละเอียด error ออกไป)
export default defineEventHandler(async () => {
  let db = false
  try {
    await useDb().execute(sql`select 1`)
    db = true
  } catch {
    db = false
  }
  return { ok: true, db }
})
