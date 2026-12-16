// Zod schema และชนิดข้อมูลของหน้าจัดการบัญชีผู้ใช้ (ADM-4) ใช้ร่วมกันทั้งหน้า /admin/users และ server
// สัญญา API ดู docs/api/admin-users.md
import { z } from 'zod'
import { ROLES, type Role } from './auth'
import { importRowSchema } from './import'
import { OVERVIEW_GROUPS } from './overview'

export const USERS_MAX_LIMIT = 100
export const USERS_DEFAULT_LIMIT = 20
export const USERS_MAX_PAGE = 1000

// query string ของ GET /api/admin/users
export const userListQuerySchema = z.object({
  // ค้นหาบางส่วนของชื่อ อีเมล หรือรหัสนักศึกษา (ไม่สนตัวพิมพ์)
  q: z.string().trim().max(100, { error: 'คำค้นยาวเกินไป' }).optional(),
  role: z.enum(ROLES, { error: 'role ไม่ถูกต้อง' }).optional(),
  cohortId: z.uuid({ error: 'รุ่นไม่ถูกต้อง' }).optional(),
  // กลุ่มจากหน้าภาพรวม (ADM-6) ได้เฉพาะนักศึกษาที่บัญชีเปิดใช้งาน ให้ตรงกับตัวเลขในหน้าภาพรวม
  group: z.enum(OVERVIEW_GROUPS, { error: 'กลุ่มไม่ถูกต้อง' }).optional(),
  page: z.coerce
    .number({ error: 'หน้าไม่ถูกต้อง' })
    .int({ error: 'หน้าไม่ถูกต้อง' })
    .min(1, { error: 'หน้าไม่ถูกต้อง' })
    .max(USERS_MAX_PAGE, { error: `หน้าต้องไม่เกิน ${USERS_MAX_PAGE}` })
    .default(1),
  limit: z.coerce
    .number({ error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
    .int({ error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
    .min(1, { error: 'จำนวนต่อหน้าไม่ถูกต้อง' })
    .max(USERS_MAX_LIMIT, { error: `จำนวนต่อหน้าต้องไม่เกิน ${USERS_MAX_LIMIT}` })
    .default(USERS_DEFAULT_LIMIT)
})

export type UserListQuery = z.output<typeof userListQuerySchema>

// body ของ PATCH /api/admin/users/:id
// strictObject: ส่ง role, email หรือฟิลด์อื่นมาด้วยได้ 400 (เปลี่ยน role ใช้ POST /role ของซูเปอร์แอดมิน)
// position ส่ง null หรือ "" = ลบตำแหน่ง
export const userUpdateSchema = z
  .strictObject({
    name: importRowSchema.shape.name.optional(),
    studentCode: importRowSchema.shape.studentCode.optional(),
    position: z
      .string()
      .trim()
      .max(200, { error: 'ตำแหน่งยาวเกิน 200 ตัว' })
      .transform((v) => v || null)
      .nullable()
      .optional(),
    // ผูกบริษัท (ADM-5) null = ไม่ผูกบริษัท
    companyId: z.uuid({ error: 'บริษัทไม่ถูกต้อง' }).nullable().optional()
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'ไม่มีข้อมูลที่จะแก้'
  })

export type UserUpdateBody = z.output<typeof userUpdateSchema>

// body ของ POST /api/admin/users/:id/active
export const userActiveSchema = z.strictObject({ isActive: z.boolean() })

// role ที่ซูเปอร์แอดมินเปลี่ยนให้กันได้ (SYS-1) บัญชีนักศึกษาผูกกับแถว students จึงไม่อยู่ในชุดนี้
export const STAFF_ROLES = ['advisor', 'admin', 'superadmin'] as const

// body ของ POST /api/admin/users/:id/role (เฉพาะซูเปอร์แอดมิน)
export const userRoleSchema = z.strictObject({
  role: z.enum(STAFF_ROLES, { error: 'role ไม่ถูกต้อง' })
})

// body ของ POST /api/admin/users สร้างบัญชีแอดมิน (เฉพาะซูเปอร์แอดมิน) และสคริปต์สร้างซูเปอร์แอดมินคนแรก
export const adminCreateSchema = z.strictObject({
  email: importRowSchema.shape.email,
  name: importRowSchema.shape.name
})

export type AdminCreateBody = z.output<typeof adminCreateSchema>

export interface AdminUserItem {
  id: string
  email: string
  name: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  // ล็อกอยู่ตอนนี้ (lockedUntil ยังไม่ผ่าน)
  locked: boolean
  lockedUntil: string | null
  failedAttempts: number
  studentCode: string | null
  cohortId: string | null
  cohortName: string | null
  position: string | null
  companyId: string | null
  companyName: string | null
  createdAt: string
}

export interface AdminUserPage {
  items: AdminUserItem[]
  total: number
  page: number
  limit: number
}

// รหัสผ่านใหม่แสดงครั้งเดียวในการตอบกลับนี้ ไม่เก็บและไม่เขียนลง log
export interface ResetPasswordResponse {
  password: string
}

// รหัสผ่านเริ่มต้นแสดงครั้งเดียวเช่นเดียวกับ ResetPasswordResponse
export interface AdminCreateResponse {
  user: AdminUserItem
  password: string
}
