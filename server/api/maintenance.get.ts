import type { MaintenanceState } from '../../shared/schemas/system-status'
import { useDb } from '../db'
import { getSetting } from '../services/settings'

// GET /api/maintenance (SYS-4) สาธารณะ: หน้าเว็บใช้ตัดสินว่าจะแสดงหน้าแจ้งปิดปรับปรุงหรือไม่
// ข้อความเป็นสิ่งที่ทุกคนเห็นอยู่แล้ว ค่าอ่านจาก cache ของ getSettings
export default defineEventHandler(async (event): Promise<MaintenanceState> => {
  setResponseHeader(event, 'cache-control', 'no-store')
  return getSetting(useDb(), 'maintenance')
})
