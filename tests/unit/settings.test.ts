import { describe, expect, it } from 'vitest'
import {
  SETTING_DEFAULTS,
  SETTING_KEYS,
  SETTING_SCHEMAS,
  settingsPatchSchema
} from '../../shared/schemas/settings'

describe('SYS-2 ค่าตั้งของระบบ', () => {
  it('ค่าเริ่มต้นทุกตัวผ่าน schema ของตัวเอง', () => {
    for (const k of SETTING_KEYS)
      expect(SETTING_SCHEMAS[k].safeParse(SETTING_DEFAULTS[k]).success).toBe(true)
  })

  it('patch รับเฉพาะคีย์ที่รู้จักและค่าในช่วง', () => {
    expect(settingsPatchSchema.safeParse({ logLockDays: 10 }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ logLockDays: 0 }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ unknown: 1 }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({}).success).toBe(false)
    expect(
      settingsPatchSchema.safeParse({ attachmentTypes: ['image/png', 'image/png'] }).success
    ).toBe(false)
    expect(
      settingsPatchSchema.safeParse({ maintenance: { enabled: true, message: 'ปิดปรับปรุง', x: 1 } })
        .success
    ).toBe(false)
  })
})
