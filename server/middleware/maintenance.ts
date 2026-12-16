import { MAINTENANCE_DEFAULT_MESSAGE } from '../../shared/schemas/system-status'
import { useDb } from '../db'
import { maintenanceBlocks } from '../services/maintenance'
import { getSetting } from '../services/settings'

// SYS-4: โหมดปิดปรับปรุง ตอบ 503 ให้ API ทุกตัวยกเว้น allow-list และซูเปอร์แอดมินที่ล็อกอินอยู่
// หน้าเว็บ (ไม่ใช่ /api) ผ่านไปให้ฝั่ง client แสดงหน้าแจ้ง (app/middleware/maintenance.global.ts)
export default defineEventHandler(async (event) => {
  // path ที่ไม่ถูกบล็อกแม้เปิดโหมด (ไฟล์ static, หน้าเว็บ, allow-list) ไม่ต้องแตะฐานข้อมูล
  if (!maintenanceBlocks(event.path, null, { enabled: true })) return
  let maintenance
  try {
    maintenance = await getSetting(useDb(), 'maintenance')
  } catch {
    // ฐานข้อมูลล่ม: ปล่อยผ่าน route จะตอบ error เอง (โหมดนี้ไม่ใช่ด่านสิทธิ์ ด่านจริงคือ requireRole)
    return
  }
  if (!maintenance.enabled) return
  // ตรวจ role จาก session ในฐานข้อมูล (getCurrentUser) ไม่เชื่อค่าจาก client
  const user = await getCurrentUser(event).catch(() => null)
  if (!maintenanceBlocks(event.path, user?.role ?? null, maintenance)) return
  setResponseStatus(event, 503)
  setResponseHeaders(event, { 'retry-after': 300, 'cache-control': 'no-store' })
  return {
    statusCode: 503,
    message: maintenance.message || MAINTENANCE_DEFAULT_MESSAGE,
    data: { maintenance: true }
  }
})
