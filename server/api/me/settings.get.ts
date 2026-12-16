import type { Settings } from '../../../shared/schemas/settings'
import { useDb } from '../../db'
import { getSettings } from '../../services/settings'

export type MySettings = Pick<
  Settings,
  'logLockDays' | 'attachmentMaxMb' | 'attachmentTypes' | 'passwordMinLength'
>

// GET /api/me/settings (SYS-2) ค่าตั้งที่หน้าเว็บของผู้ใช้ทุก role ต้องใช้แสดงผล (ไม่มีค่าที่เป็นความลับ)
// เรียกได้ก่อนเปลี่ยนรหัสครั้งแรก เพราะหน้า /change-password ต้องแสดงความยาวรหัสขั้นต่ำ
export default defineEventHandler(async (event): Promise<MySettings> => {
  await requireLogin(event)
  const s = await getSettings(useDb())
  return {
    logLockDays: s.logLockDays,
    attachmentMaxMb: s.attachmentMaxMb,
    attachmentTypes: s.attachmentTypes,
    passwordMinLength: s.passwordMinLength
  }
})
