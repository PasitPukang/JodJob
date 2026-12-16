import type { SystemStatus } from '../../../shared/schemas/system-status'
import { useDb } from '../../db'
import { getSystemStatus } from '../../services/maintenance'

// GET /api/superadmin/status (SYS-4) สถานะฐานข้อมูล เวอร์ชันแอป พื้นที่ไฟล์แนบ และโหมดปิดปรับปรุง
export default defineEventHandler(async (event): Promise<SystemStatus> => {
  await requireRole(event, 'superadmin')
  setResponseHeader(event, 'cache-control', 'no-store')
  return getSystemStatus(useDb())
})
