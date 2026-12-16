import { SETTING_DEFAULTS, settingsPatchSchema } from '../../../shared/schemas/settings'
import { useDb } from '../../db'
import { assertSameOrigin, validationError } from '../../services/cohorts'
import { getSettings, updateSettings } from '../../services/settings'
import type { SettingsResponse } from './settings.get'

// PATCH /api/superadmin/settings (SYS-2) แก้เฉพาะคีย์ที่ส่งมา มีผลทันที (ล้าง cache หลัง commit)
// audit setting_updated ต่อคีย์ที่เปลี่ยนจริง พร้อมค่าเก่าและค่าใหม่
export default defineEventHandler(async (event): Promise<SettingsResponse> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'superadmin')
  const parsed = settingsPatchSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const db = useDb()
  await updateSettings(db, parsed.data, user.id, requestIp(event))
  return { settings: await getSettings(db), defaults: SETTING_DEFAULTS }
})
