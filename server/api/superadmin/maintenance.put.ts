import { SETTING_SCHEMAS } from '../../../shared/schemas/settings'
import type { MaintenanceState } from '../../../shared/schemas/system-status'
import { useDb } from '../../db'
import { assertSameOrigin, validationError } from '../../services/cohorts'
import { updateSettings } from '../../services/settings'

// PUT /api/superadmin/maintenance (SYS-4) เปิด/ปิดโหมดปิดปรับปรุง audit setting_updated (key=maintenance) ใน updateSettings
export default defineEventHandler(async (event): Promise<MaintenanceState> => {
  assertSameOrigin(event)
  const actor = await requireRole(event, 'superadmin')
  const parsed = SETTING_SCHEMAS.maintenance.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)
  await updateSettings(useDb(), { maintenance: parsed.data }, actor.id, requestIp(event))
  return parsed.data
})
