// Zod schema และชนิดข้อมูลของบริษัทที่ฝึกงาน (ADM-5) ใช้ร่วมกันทั้งหน้า /admin/companies และ server
// สัญญา API ดู docs/api/admin-companies.md
import { z } from 'zod'

export const COMPANY_NAME_MAX = 200
export const COMPANY_ADDRESS_MAX = 500

// ช่องว่างหรือ null = ไม่มีค่า
const optionalCoord = (label: string, limit: number) =>
  z
    .number({ error: `${label}ต้องเป็นตัวเลข` })
    .min(-limit, { error: `${label}ต้องอยู่ระหว่าง -${limit} ถึง ${limit}` })
    .max(limit, { error: `${label}ต้องอยู่ระหว่าง -${limit} ถึง ${limit}` })
    .nullable()
    .default(null)

// สร้างและแก้บริษัทใช้ schema เดียวกัน (แก้ = ส่งค่าใหม่ทั้งชุด)
export const companyInputSchema = z
  .strictObject({
    name: z
      .string({ error: 'ต้องกรอกชื่อบริษัท' })
      .trim()
      .min(1, { error: 'ต้องกรอกชื่อบริษัท' })
      .max(COMPANY_NAME_MAX, { error: `ชื่อบริษัทยาวเกิน ${COMPANY_NAME_MAX} ตัว` }),
    address: z
      .string()
      .trim()
      .max(COMPANY_ADDRESS_MAX, { error: `ที่อยู่ยาวเกิน ${COMPANY_ADDRESS_MAX} ตัว` })
      .transform((v) => v || null)
      .nullable()
      .default(null),
    lat: optionalCoord('ละติจูด', 90),
    lng: optionalCoord('ลองจิจูด', 180)
  })
  .refine((v) => (v.lat === null) === (v.lng === null), {
    path: ['lng'],
    error: 'ต้องกรอกละติจูดและลองจิจูดคู่กัน'
  })

export type CompanyInput = z.output<typeof companyInputSchema>

export const companyIdSchema = z.uuid({ error: 'รหัสบริษัทไม่ถูกต้อง' })

export interface CompanyItem {
  id: string
  name: string
  address: string | null
  lat: number | null
  lng: number | null
  studentCount: number
}
