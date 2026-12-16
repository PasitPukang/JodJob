import { describe, expect, it } from 'vitest'
import { companyInputSchema } from '../../shared/schemas/company'
import { userUpdateSchema } from '../../shared/schemas/user-admin'
import { isDuplicateCompanyName } from '../../server/services/companies'

describe('companyInputSchema (ADM-5)', () => {
  it('trim ชื่อ ที่อยู่ว่าง = null และพิกัดไม่ส่ง = null', () => {
    expect(companyInputSchema.parse({ name: ' บริษัท ก ', address: '  ' })).toEqual({
      name: 'บริษัท ก',
      address: null,
      lat: null,
      lng: null
    })
  })

  it('ชื่อว่างหรือยาวเกินไม่ผ่าน', () => {
    expect(companyInputSchema.safeParse({ name: '  ' }).success).toBe(false)
    expect(companyInputSchema.safeParse({ name: 'ก'.repeat(201) }).success).toBe(false)
  })

  it('พิกัดต้องเป็นตัวเลขในช่วง และต้องมาคู่กัน', () => {
    expect(companyInputSchema.safeParse({ name: 'ก', lat: 13.7, lng: 100.5 }).success).toBe(true)
    expect(companyInputSchema.safeParse({ name: 'ก', lat: 91, lng: 100 }).success).toBe(false)
    expect(companyInputSchema.safeParse({ name: 'ก', lat: 13, lng: 181 }).success).toBe(false)
    expect(companyInputSchema.safeParse({ name: 'ก', lat: 'abc', lng: 100 }).success).toBe(false)
    expect(companyInputSchema.safeParse({ name: 'ก', lat: 13.7 }).success).toBe(false)
  })

  it('ฟิลด์อื่นไม่รับ', () => {
    expect(companyInputSchema.safeParse({ name: 'ก', id: 'x' }).success).toBe(false)
  })
})

describe('userUpdateSchema companyId (ADM-5)', () => {
  it('รับ uuid หรือ null และปฏิเสธค่าอื่น', () => {
    const id = '00000000-0000-4000-8000-000000000000'
    expect(userUpdateSchema.parse({ companyId: id })).toEqual({ companyId: id })
    expect(userUpdateSchema.parse({ companyId: null })).toEqual({ companyId: null })
    expect(userUpdateSchema.safeParse({ companyId: 'abc' }).success).toBe(false)
  })
})

describe('isDuplicateCompanyName', () => {
  it('จับเฉพาะ 23505 ของ companies_name_unique (รวมที่ drizzle ห่อใน cause)', () => {
    const dup = { code: '23505', constraint_name: 'companies_name_unique' }
    expect(isDuplicateCompanyName(dup)).toBe(true)
    expect(isDuplicateCompanyName({ cause: dup })).toBe(true)
    expect(isDuplicateCompanyName({ code: '23505', constraint_name: 'other' })).toBe(false)
    expect(isDuplicateCompanyName(null)).toBe(false)
  })
})
