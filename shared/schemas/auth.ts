import { z } from 'zod'
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('อีเมลไม่ถูกต้อง'),
  password: z.string().min(1, 'กรอกรหัสผ่าน').max(200)
})
export type LoginInput = z.infer<typeof loginSchema>
