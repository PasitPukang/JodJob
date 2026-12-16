import { SLOT_TAKEN_MESSAGE, slotIdSchema, type SlotItem } from '../../../../../shared/schemas/slot'
import { useDb } from '../../../../db'
import { assertSameOrigin } from '../../../../services/cohorts'
import { getStudentIdForUser } from '../../../../services/logs'
import { bookSlot } from '../../../../services/slots'

// POST /api/me/slots/:id/book (SLOT-1) จองรอบ: conditional update กันจองชน + audit slot_booked
export default defineEventHandler(async (event): Promise<SlotItem> => {
  assertSameOrigin(event)
  const user = await requireRole(event, 'student')
  const id = slotIdSchema.safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 404, message: 'ไม่พบรอบ' })
  const studentId = await getStudentIdForUser(useDb(), user.id)
  if (!studentId) throw createError({ statusCode: 404, message: 'ยังไม่มีข้อมูลนักศึกษาของบัญชีนี้' })

  const result = await bookSlot(useDb(), studentId, user.id, id.data, requestIp(event))
  if (result.kind === 'taken') throw createError({ statusCode: 409, message: SLOT_TAKEN_MESSAGE })
  if (result.kind === 'already_booked') {
    throw createError({ statusCode: 409, message: 'คุณจองรอบไว้แล้ว' })
  }
  if (result.kind === 'not_found') throw createError({ statusCode: 404, message: 'ไม่พบรอบ' })
  return result.slot
})
