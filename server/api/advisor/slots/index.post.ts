import { slotCreateSchema, type SlotItem } from '../../../../shared/schemas/slot'
import { useDb } from '../../../db'
import { assertSameOrigin, validationError } from '../../../services/cohorts'
import { createSlot } from '../../../services/slots'

// POST /api/advisor/slots (SLOT-1) อาจารย์สร้างรอบ (รุ่น + วันเวลา) + audit slot_created ใน transaction เดียว
export default defineEventHandler(async (event): Promise<SlotItem> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'advisor')
  const parsed = slotCreateSchema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) throw validationError(parsed.error)

  const result = await createSlot(useDb(), user.id, parsed.data, requestIp(event))
  if (result.kind === 'past') throw createError({ statusCode: 400, message: 'ต้องเป็นเวลาในอนาคต' })
  if (result.kind === 'bad_cohort') {
    throw createError({ statusCode: 400, message: 'ไม่มีนักศึกษาที่คุณดูแลในรุ่นนี้' })
  }
  if (result.kind === 'duplicate') {
    throw createError({ statusCode: 409, message: 'มีรอบเวลานี้อยู่แล้ว' })
  }
  setResponseStatus(event, 201)
  return result.slot
})
