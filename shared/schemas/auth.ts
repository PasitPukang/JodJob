// Zod schema ของ API ล็อกอิน (AUTH-1) ใช้ร่วมกันทั้งหน้า /login และ server
// สัญญา API ดู docs/api/auth.md
import { z } from 'zod'

// superadmin (SYS-1) ทำได้ทุกอย่างที่ admin ทำได้ และใช้หน้า /admin ร่วมกัน
export const ROLES = ['student', 'advisor', 'admin', 'superadmin'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABEL: Record<Role, string> = {
  student: 'นักศึกษา',
  advisor: 'อาจารย์นิเทศ',
  admin: 'แอดมิน',
  superadmin: 'ซูเปอร์แอดมิน'
}

// หน้าหลักของแต่ละ role (/student /advisor /admin)
export function roleHome(role: Role): Exclude<Role, 'superadmin'> {
  return role === 'superadmin' ? 'admin' : role
}

export const loginSchema = z.object({
  // ตัดช่องว่างและแปลงเป็นตัวพิมพ์เล็กก่อนตรวจรูปแบบ (users.email เก็บตัวพิมพ์เล็กเสมอ)
  email: z
    .string({ error: 'กรุณากรอกอีเมล' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'รูปแบบอีเมลไม่ถูกต้อง' }).max(255, { error: 'อีเมลยาวเกินไป' })),
  password: z
    .string({ error: 'กรุณากรอกรหัสผ่าน' })
    .min(1, { error: 'กรุณากรอกรหัสผ่าน' })
    .max(200, { error: 'รหัสผ่านยาวเกินไป' })
})

export type LoginInput = z.input<typeof loginSchema>
export type LoginBody = z.output<typeof loginSchema>

// เปลี่ยนรหัสผ่าน (AUTH-2) ใช้ทั้งหน้า /change-password และ server
// 8 คือขั้นต่ำสุดเสมอ ค่าที่ซูเปอร์แอดมินตั้ง (passwordMinLength, SYS-2) server ตรวจเพิ่มใน route
export const PASSWORD_MIN_LENGTH = 8

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ error: 'กรุณากรอกรหัสผ่านเดิม' })
      .min(1, { error: 'กรุณากรอกรหัสผ่านเดิม' })
      .max(200, { error: 'รหัสผ่านยาวเกินไป' }),
    newPassword: z
      .string({ error: 'กรุณากรอกรหัสผ่านใหม่' })
      .min(PASSWORD_MIN_LENGTH, { error: `รหัสผ่านใหม่ต้องมีอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัว` })
      .max(200, { error: 'รหัสผ่านยาวเกินไป' }),
    confirmPassword: z.string({ error: 'กรุณายืนยันรหัสผ่านใหม่' })
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    error: 'รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม'
  })
  .refine((v) => v.confirmPassword === v.newPassword, {
    path: ['confirmPassword'],
    error: 'รหัสผ่านยืนยันไม่ตรงกัน'
  })

export type ChangePasswordInput = z.input<typeof changePasswordSchema>
export type ChangePasswordBody = z.output<typeof changePasswordSchema>

export const WRONG_CURRENT_PASSWORD_MESSAGE = 'รหัสผ่านเดิมไม่ถูกต้อง'
export const MUST_CHANGE_PASSWORD_MESSAGE = 'กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน'

// ข้อมูลผู้ใช้ที่ API ส่งกลับและเก็บใน session (ห้ามใส่ข้อมูลลับ)
export interface AuthUser {
  id: string
  name: string
  email: string
  role: Role
  mustChangePassword: boolean
}

export type LoginRedirect = '/student' | '/advisor' | '/admin' | '/change-password'

export interface LoginResponse {
  user: AuthUser
  redirectTo: LoginRedirect
}

export interface ChangePasswordResponse {
  user: AuthUser
  redirectTo: LoginRedirect
}

export interface MeResponse {
  user: AuthUser
}

// 401 และ 423 ตอบเป็น { message } ส่วน 423 มี retryAfterMinutes เพิ่ม
export interface AuthErrorResponse {
  message: string
  retryAfterMinutes?: number
}
