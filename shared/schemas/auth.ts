// Zod schema ของ API ล็อกอิน (AUTH-1) ใช้ร่วมกันทั้งหน้า /login และ server
// สัญญา API ดู docs/api/auth.md
import { z } from 'zod'

export const ROLES = ['student', 'advisor', 'admin'] as const
export type Role = (typeof ROLES)[number]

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

export interface MeResponse {
  user: AuthUser
}

// 401 และ 423 ตอบเป็น { message } ส่วน 423 มี retryAfterMinutes เพิ่ม
export interface AuthErrorResponse {
  message: string
  retryAfterMinutes?: number
}
