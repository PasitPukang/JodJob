import { userListQuerySchema, type AdminUserPage } from '../../../../shared/schemas/user-admin'
import { useDb } from '../../../db'
import { listUsers } from '../../../services/users-admin'

// GET /api/admin/users (ADM-4) ค้นหาผู้ใช้ด้วยชื่อ อีเมล รหัสนักศึกษา กรองตามรุ่นและ role แบ่งหน้า
export default defineEventHandler(async (event): Promise<AdminUserPage> => {
  await requireRole(event, 'admin')
  const parsed = userListQuerySchema.safeParse(getQuery(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'ข้อมูลไม่ถูกต้อง',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }
    })
  }
  return listUsers(useDb(), parsed.data)
})
