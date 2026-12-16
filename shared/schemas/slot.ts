// Zod schema และชนิดข้อมูลของรอบพรีเซ็น (SLOT-1) ใช้ร่วมกันทั้งหน้าและ server
// สัญญา API ดู docs/api/slots.md
import { z } from 'zod'

export const slotIdSchema = z.uuid({ error: 'รหัสรอบไม่ถูกต้อง' })

export const slotCreateSchema = z.strictObject({
  cohortId: z.uuid({ error: 'รหัสรุ่นไม่ถูกต้อง' }),
  // ISO 8601 ต้องระบุ offset (หน้าเว็บส่งเวลาไทย +07:00) แล้วเก็บเป็น timestamptz
  startsAt: z.iso.datetime({ offset: true, error: 'วันและเวลาไม่ถูกต้อง' })
})

export type SlotCreateInput = z.output<typeof slotCreateSchema>

export interface SlotItem {
  id: string
  cohortId: string
  startsAt: string
  // ชื่อนักศึกษาที่จอง null = ว่าง
  studentName: string | null
}

export interface AdvisorSlotsResponse {
  slots: SlotItem[]
  cohorts: { id: string; name: string }[]
}

export interface StudentSlotsResponse {
  mine: SlotItem | null
  available: SlotItem[]
}

export const SLOT_TAKEN_MESSAGE = 'มีคนจองแล้ว'

// แสดงเวลาตามเวลาไทยเสมอ (ไม่ขึ้นกับ timezone ของเครื่อง)
export const formatSlotTime = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'full',
    timeStyle: 'short'
  })
