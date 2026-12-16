// Zod schema และชนิดข้อมูลของคอมเมนต์ในบันทึก (ADV-2) ใช้ร่วมกันทั้งหน้าเว็บและ server
// สัญญา API ดู docs/api/comments.md
import { z } from 'zod'
import type { Role } from './auth'

export const MAX_COMMENT = 2000

export const commentBodySchema = z.object({
  body: z
    .string({ error: 'กรุณาพิมพ์คอมเมนต์' })
    .trim()
    .min(1, { error: 'กรุณาพิมพ์คอมเมนต์' })
    .max(MAX_COMMENT, { error: `ยาวได้ไม่เกิน ${MAX_COMMENT} ตัวอักษร` })
})

export type CommentBody = z.output<typeof commentBodySchema>

export interface Comment {
  id: string
  body: string
  authorName: string
  authorRole: Role
  // ผู้ที่ล็อกอินเป็นคนเขียน
  mine: boolean
  // ของอีกฝ่ายที่เขียนหลังจากเปิดเธรดครั้งก่อน
  isNew: boolean
  createdAt: string
}

export interface CommentsResponse {
  comments: Comment[]
}
