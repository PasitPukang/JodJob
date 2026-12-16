// ค่าตั้งของระบบ (SYS-2, SYS-4) ทุกค่ามีค่าเริ่มต้นในโค้ดและตรวจช่วงค่าด้วย Zod
// แถวใน system_settings มีเฉพาะค่าที่ซูเปอร์แอดมินเคยแก้ ค่าที่ไม่มีแถวใช้ค่าเริ่มต้น
// ไฟล์นี้เป็นสัญญาร่วมของ SYS-2 และ SYS-4 ห้ามแก้แยกกันในสอง branch
import { z } from 'zod'

const int = (min: number, max: number, label: string) =>
  z
    .number({ error: `${label}ต้องเป็นตัวเลข` })
    .int({ error: `${label}ต้องเป็นจำนวนเต็ม` })
    .min(min, { error: `${label}ต้องไม่น้อยกว่า ${min}` })
    .max(max, { error: `${label}ต้องไม่เกิน ${max}` })

export const ATTACHMENT_TYPE_OPTIONS = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf'
] as const

export const SETTING_SCHEMAS = {
  // จำนวนวันก่อนล็อกบันทึก (เดิม LOCK_AFTER_DAYS)
  logLockDays: int(1, 60, 'จำนวนวันก่อนล็อก'),
  // ขนาดไฟล์แนบต่อไฟล์ (MB) และชนิดที่รับ (เดิม MAX_ATTACHMENT_BYTES, ATTACHMENT_ACCEPT)
  attachmentMaxMb: int(1, 20, 'ขนาดไฟล์แนบ'),
  attachmentTypes: z
    .array(z.enum(ATTACHMENT_TYPE_OPTIONS, { error: 'ชนิดไฟล์ไม่ถูกต้อง' }))
    .min(1, { error: 'ต้องเลือกอย่างน้อย 1 ชนิด' })
    .refine((v) => new Set(v).size === v.length, { error: 'ชนิดไฟล์ซ้ำ' }),
  // นโยบายรหัสผ่านและการล็อกบัญชี (เดิม PASSWORD_MIN_LENGTH, MAX_FAILED_ATTEMPTS, LOCK_MINUTES)
  passwordMinLength: int(8, 64, 'ความยาวรหัสผ่าน'),
  maxFailedAttempts: int(3, 20, 'จำนวนครั้งใส่รหัสผิด'),
  // เพดาน 120 นาที: superadmin ปลดล็อกตัวเองไม่ได้ ถ้าถูกคนอื่นเดารหัสผิดจนล็อกจะรอนานเกินไป
  lockMinutes: int(1, 120, 'เวลาล็อกบัญชี'),
  // อายุ session เป็นชั่วโมง (เดิม SESSION_MAX_AGE_SECONDS)
  sessionMaxAgeHours: int(1, 72, 'อายุ session'),
  // ชื่อคณะและหน่วยงานบนเล่มรายงาน
  facultyName: z.string().trim().max(200, { error: 'ชื่อคณะยาวเกิน 200 ตัว' }),
  departmentName: z.string().trim().max(200, { error: 'ชื่อหน่วยงานยาวเกิน 200 ตัว' }),
  // โหมดปิดปรับปรุง (SYS-4)
  maintenance: z.strictObject({
    enabled: z.boolean(),
    message: z.string().trim().max(500, { error: 'ข้อความยาวเกิน 500 ตัว' })
  })
} as const

export type SettingKey = keyof typeof SETTING_SCHEMAS
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTING_SCHEMAS)[K]>
export type Settings = { [K in SettingKey]: SettingValue<K> }

export const SETTING_DEFAULTS: Settings = {
  logLockDays: 7,
  attachmentMaxMb: 5,
  attachmentTypes: [...ATTACHMENT_TYPE_OPTIONS],
  passwordMinLength: 8,
  maxFailedAttempts: 5,
  lockMinutes: 15,
  sessionMaxAgeHours: 8,
  facultyName: '',
  departmentName: '',
  maintenance: { enabled: false, message: '' }
}

export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[]

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTING_SCHEMAS, key)
}

// body ของการแก้ค่าตั้ง: ส่งเฉพาะคีย์ที่จะแก้ คีย์ที่ไม่รู้จักได้ 400
export const settingsPatchSchema = z
  .strictObject(
    Object.fromEntries(SETTING_KEYS.map((k) => [k, SETTING_SCHEMAS[k].optional()])) as {
      [K in SettingKey]: z.ZodOptional<(typeof SETTING_SCHEMAS)[K]>
    }
  )
  .refine((v) => Object.values(v).some((x) => x !== undefined), { error: 'ไม่มีค่าที่จะแก้' })
