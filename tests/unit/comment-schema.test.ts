import { describe, expect, it } from 'vitest'
import { MAX_COMMENT, commentBodySchema } from '../../shared/schemas/comment'

describe('ADV-2 commentBodySchema', () => {
  it('ตัดช่องว่างหัวท้าย', () => {
    expect(commentBodySchema.parse({ body: '  ดีมาก  ' })).toEqual({ body: 'ดีมาก' })
  })

  it('ว่างหรือมีแต่ช่องว่างไม่ได้', () => {
    expect(commentBodySchema.safeParse({ body: '   ' }).success).toBe(false)
    expect(commentBodySchema.safeParse({}).success).toBe(false)
    expect(commentBodySchema.safeParse({ body: 123 }).success).toBe(false)
  })

  it(`ยาวได้ไม่เกิน ${MAX_COMMENT} ตัวอักษร`, () => {
    expect(commentBodySchema.safeParse({ body: 'ก'.repeat(MAX_COMMENT) }).success).toBe(true)
    expect(commentBodySchema.safeParse({ body: 'ก'.repeat(MAX_COMMENT + 1) }).success).toBe(false)
  })

  it('เก็บ HTML เป็นข้อความตามที่พิมพ์ (หน้าเว็บแสดงแบบ text ไม่ใช้ v-html)', () => {
    expect(commentBodySchema.parse({ body: '<b>x</b>' }).body).toBe('<b>x</b>')
  })
})
