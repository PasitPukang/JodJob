import { asc } from 'drizzle-orm'
import { useDb } from '../../../db'
import { cohorts } from '../../../db/schema'

// GET /api/admin/users/cohorts (ADM-4) รายชื่อรุ่นสำหรับตัวกรองหน้า /admin/users
// shortcut: ใช้แทน API รุ่นที่ยังไม่มีบน main เปลี่ยนไปใช้ /api/admin/cohorts เมื่อ merge แล้ว
export default defineEventHandler(async (event): Promise<Array<{ id: string; name: string }>> => {
  await requireRole(event, 'admin')
  return useDb()
    .select({ id: cohorts.id, name: cohorts.name })
    .from(cohorts)
    .orderBy(asc(cohorts.name))
})
