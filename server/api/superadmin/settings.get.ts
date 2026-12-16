import { SETTING_DEFAULTS, type Settings } from '../../../shared/schemas/settings'
import { useDb } from '../../db'
import { getSettings } from '../../services/settings'

export interface SettingsResponse {
  settings: Settings
  defaults: Settings
}

// GET /api/superadmin/settings (SYS-2) ค่าตั้งปัจจุบันและค่าเริ่มต้นในโค้ด
export default defineEventHandler(async (event): Promise<SettingsResponse> => {
  await requireRole(event, 'superadmin')
  return { settings: await getSettings(useDb()), defaults: SETTING_DEFAULTS }
})
