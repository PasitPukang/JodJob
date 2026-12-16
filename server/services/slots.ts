// รอบพรีเซ็น (SLOT-1) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// กันจองชน: UPDATE ... WHERE student_id IS NULL แบบ atomic (Postgres ล็อกแถวให้เอง คนที่ 2 เห็นว่าไม่ว่างแล้วได้ 0 แถว)
// ไม่มีแก้/ลบรอบและยกเลิกจอง: AC ไม่ได้ขอ (ตาราง scores อ้างรอบแบบ restrict)
import { and, asc, eq, gt, isNull } from 'drizzle-orm'
import type {
  AdvisorSlotsResponse,
  SlotItem,
  StudentSlotsResponse
} from '../../shared/schemas/slot'
import type { Db } from '../db'
import { cohorts, presentationSlots, students, users } from '../db/schema'
import { recordAudit } from './audit'

export const SLOT_STARTS_UNIQUE = 'presentation_slots_advisor_id_starts_at_unique'
export const SLOT_STUDENT_UNIQUE = 'presentation_slots_student_id_unique'

// 23505 ของ constraint ที่ระบุ (drizzle อาจห่อ error ไว้ใน cause)
export function isUniqueViolation(e: unknown, constraint: string): boolean {
  type PgErr = { code?: string; constraint_name?: string; constraint?: string }
  const err = e as (PgErr & { cause?: PgErr }) | null | undefined
  return [err, err?.cause].some(
    (x) => x?.code === '23505' && (x.constraint_name ?? x.constraint) === constraint
  )
}

const slotFields = {
  id: presentationSlots.id,
  cohortId: presentationSlots.cohortId,
  startsAt: presentationSlots.startsAt,
  studentName: users.name
}

const toItem = (r: {
  id: string
  cohortId: string
  startsAt: Date
  studentName: string | null
}): SlotItem => ({ ...r, startsAt: r.startsAt.toISOString() })

// รอบทั้งหมดของอาจารย์ + รุ่นที่ใช้สร้างรอบได้ (รุ่นของนักศึกษาที่ดูแล)
export async function listAdvisorSlots(db: Db, advisorId: string): Promise<AdvisorSlotsResponse> {
  const [rows, cohortRows] = await Promise.all([
    db
      .select(slotFields)
      .from(presentationSlots)
      .leftJoin(students, eq(students.id, presentationSlots.studentId))
      .leftJoin(users, eq(users.id, students.userId))
      .where(eq(presentationSlots.advisorId, advisorId))
      .orderBy(asc(presentationSlots.startsAt)),
    db
      .selectDistinct({ id: cohorts.id, name: cohorts.name })
      .from(students)
      .innerJoin(cohorts, eq(cohorts.id, students.cohortId))
      .where(eq(students.advisorId, advisorId))
      .orderBy(asc(cohorts.name))
  ])
  return { slots: rows.map(toItem), cohorts: cohortRows }
}

export type CreateSlotResult =
  { kind: 'ok'; slot: SlotItem } | { kind: 'past' } | { kind: 'bad_cohort' } | { kind: 'duplicate' }

export async function createSlot(
  db: Db,
  advisorId: string,
  input: { cohortId: string; startsAt: string },
  ip: string | null
): Promise<CreateSlotResult> {
  const startsAt = new Date(input.startsAt)
  if (startsAt.getTime() <= Date.now()) return { kind: 'past' }
  try {
    return await db.transaction(async (tx) => {
      // สร้างรอบได้เฉพาะรุ่นที่อาจารย์มีนักศึกษาดูแลอยู่
      const [mine] = await tx
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.advisorId, advisorId), eq(students.cohortId, input.cohortId)))
        .limit(1)
      if (!mine) return { kind: 'bad_cohort' as const }
      const [row] = await tx
        .insert(presentationSlots)
        .values({ cohortId: input.cohortId, advisorId, startsAt })
        .returning({ id: presentationSlots.id })
      await recordAudit(
        tx,
        'slot_created',
        {
          actorId: advisorId,
          targetType: 'presentation_slot',
          targetId: row!.id,
          detail: { cohortId: input.cohortId, startsAt: input.startsAt }
        },
        ip
      )
      return {
        kind: 'ok' as const,
        slot: {
          id: row!.id,
          cohortId: input.cohortId,
          startsAt: startsAt.toISOString(),
          studentName: null
        }
      }
    })
  } catch (e) {
    if (isUniqueViolation(e, SLOT_STARTS_UNIQUE)) return { kind: 'duplicate' }
    throw e
  }
}

const studentScope = (s: { advisorId: string; cohortId: string }) =>
  and(eq(presentationSlots.advisorId, s.advisorId), eq(presentationSlots.cohortId, s.cohortId))

async function getStudent(db: Db, studentId: string) {
  const [s] = await db
    .select({ advisorId: students.advisorId, cohortId: students.cohortId })
    .from(students)
    .where(eq(students.id, studentId))
  return s?.advisorId ? { advisorId: s.advisorId, cohortId: s.cohortId } : null
}

// รอบของตัวเอง + รอบว่างที่ยังไม่ผ่านของอาจารย์และรุ่นตัวเอง (ไม่มีอาจารย์ = ไม่มีรอบให้เลือก)
export async function listStudentSlots(db: Db, studentId: string): Promise<StudentSlotsResponse> {
  const scope = await getStudent(db, studentId)
  const [mine] = await db
    .select(slotFields)
    .from(presentationSlots)
    .innerJoin(students, eq(students.id, presentationSlots.studentId))
    .innerJoin(users, eq(users.id, students.userId))
    .where(eq(presentationSlots.studentId, studentId))
  const available = scope
    ? await db
        .select({
          id: presentationSlots.id,
          cohortId: presentationSlots.cohortId,
          startsAt: presentationSlots.startsAt
        })
        .from(presentationSlots)
        .where(
          and(
            studentScope(scope),
            isNull(presentationSlots.studentId),
            gt(presentationSlots.startsAt, new Date())
          )
        )
        .orderBy(asc(presentationSlots.startsAt))
    : []
  return {
    mine: mine ? toItem(mine) : null,
    available: available.map((r) => toItem({ ...r, studentName: null }))
  }
}

export type BookSlotResult =
  | { kind: 'ok'; slot: SlotItem }
  | { kind: 'not_found' }
  | { kind: 'taken' }
  | { kind: 'already_booked' }

export async function bookSlot(
  db: Db,
  studentId: string,
  userId: string,
  slotId: string,
  ip: string | null
): Promise<BookSlotResult> {
  const scope = await getStudent(db, studentId)
  if (!scope) return { kind: 'not_found' }
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(presentationSlots)
        .set({ studentId })
        .where(
          and(
            eq(presentationSlots.id, slotId),
            isNull(presentationSlots.studentId),
            studentScope(scope),
            gt(presentationSlots.startsAt, new Date())
          )
        )
        .returning({
          id: presentationSlots.id,
          cohortId: presentationSlots.cohortId,
          startsAt: presentationSlots.startsAt
        })
      if (!row) {
        // 0 แถว: ไม่มี/นอกสิทธิ์/ผ่านไปแล้ว = ไม่พบ, มีเจ้าของแล้ว = มีคนจองแล้ว
        const [cur] = await tx
          .select({ studentId: presentationSlots.studentId })
          .from(presentationSlots)
          .where(and(eq(presentationSlots.id, slotId), studentScope(scope)))
        return { kind: cur?.studentId ? ('taken' as const) : ('not_found' as const) }
      }
      await recordAudit(
        tx,
        'slot_booked',
        {
          actorId: userId,
          targetType: 'presentation_slot',
          targetId: row.id,
          detail: { studentId }
        },
        ip
      )
      return {
        kind: 'ok' as const,
        slot: toItem({ ...row, studentName: null })
      }
    })
  } catch (e) {
    // นักศึกษา 1 คนจองได้ 1 รอบ (unique ที่ student_id)
    if (isUniqueViolation(e, SLOT_STUDENT_UNIQUE)) return { kind: 'already_booked' }
    throw e
  }
}
