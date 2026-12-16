// รุ่นและการจับคู่อาจารย์ที่ปรึกษา (ADM-2) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// ทุกการเขียนอยู่ใน transaction เดียวกับ audit (recordAudit(tx)) ผิดที่ใดที่หนึ่ง = ย้อนทั้งหมด
// ไม่มีฟังก์ชันลบรุ่น: students อ้างอิงรุ่นแบบ restrict
import { aliasedTable, and, asc, count, desc, eq, inArray } from 'drizzle-orm'
import { createError, getRequestHeader, type H3Event } from 'h3'
import type { ZodError } from 'zod'
import type {
  AdvisorOption,
  AssignAdvisorInput,
  AssignAdvisorResponse,
  CohortInput,
  CohortItem,
  CohortStudent
} from '../../shared/schemas/cohort'
import type { Db } from '../db'
import { cohorts, students, users } from '../db/schema'
import { recordAudit } from './audit'

// กัน CSRF ของ endpoint ที่เขียนข้อมูล: แบบเดียวกับ POST อื่นของแอดมิน (ไม่มี header = ไม่ใช่ browser ให้ผ่าน)
export function assertSameOrigin(event: H3Event): void {
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
}

// 400 รูปแบบเดียวกับ API อื่น (ข้อความต่อช่องอยู่ใน data.issues)
export function validationError(error: ZodError) {
  return createError({
    statusCode: 400,
    message: 'ข้อมูลไม่ถูกต้อง',
    data: { issues: error.issues.map((i) => ({ path: i.path, message: i.message })) }
  })
}

export const DUPLICATE_COHORT_MESSAGE = 'มีรุ่นชื่อนี้อยู่แล้ว'

export const COHORT_NAME_UNIQUE = 'cohorts_name_unique'

// ซ้ำเฉพาะ unique ของชื่อรุ่นเท่านั้น (23505 จาก constraint อื่นต้องโยนต่อ ไม่ใช่ตอบว่าชื่อซ้ำ)
// postgres.js ใส่ชื่อ constraint ใน constraint_name และ drizzle ห่อ error ไว้ใน cause
export function isDuplicateCohortName(e: unknown): boolean {
  type PgErr = { code?: string; constraint_name?: string; constraint?: string }
  const err = e as (PgErr & { cause?: PgErr }) | null | undefined
  return [err, err?.cause].some(
    (x) => x?.code === '23505' && (x.constraint_name ?? x.constraint) === COHORT_NAME_UNIQUE
  )
}

// ---------- รุ่น ----------

export async function listCohorts(db: Db): Promise<CohortItem[]> {
  return db
    .select({
      id: cohorts.id,
      name: cohorts.name,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate,
      studentCount: count(students.id)
    })
    .from(cohorts)
    .leftJoin(students, eq(students.cohortId, cohorts.id))
    .groupBy(cohorts.id)
    .orderBy(desc(cohorts.startDate), asc(cohorts.name))
}

export type CreateCohortResult =
  { kind: 'ok'; cohort: Omit<CohortItem, 'studentCount'> } | { kind: 'duplicate' }
export type UpdateCohortResult = CreateCohortResult | { kind: 'not_found' }

export async function createCohort(
  db: Db,
  input: CohortInput,
  actorId: string,
  ip: string | null
): Promise<CreateCohortResult> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(cohorts)
        .values({ name: input.name, startDate: input.startDate, endDate: input.endDate })
        .returning({
          id: cohorts.id,
          name: cohorts.name,
          startDate: cohorts.startDate,
          endDate: cohorts.endDate
        })
      await recordAudit(
        tx,
        'cohort_created',
        { actorId, targetType: 'cohort', targetId: row!.id, detail: { ...input } },
        ip
      )
      return { kind: 'ok' as const, cohort: row! }
    })
  } catch (e) {
    if (isDuplicateCohortName(e)) return { kind: 'duplicate' }
    throw e
  }
}

export async function updateCohort(
  db: Db,
  id: string,
  input: CohortInput,
  actorId: string,
  ip: string | null
): Promise<UpdateCohortResult> {
  try {
    return await db.transaction(async (tx) => {
      // ล็อกแถวไว้ก่อน เพื่อให้ before ใน audit ตรงกับค่าที่ถูกแทนจริง
      const [before] = await tx
        .select({ name: cohorts.name, startDate: cohorts.startDate, endDate: cohorts.endDate })
        .from(cohorts)
        .where(eq(cohorts.id, id))
        .for('update')
      if (!before) return { kind: 'not_found' as const }

      const [row] = await tx
        .update(cohorts)
        .set({ name: input.name, startDate: input.startDate, endDate: input.endDate })
        .where(eq(cohorts.id, id))
        .returning({
          id: cohorts.id,
          name: cohorts.name,
          startDate: cohorts.startDate,
          endDate: cohorts.endDate
        })
      await recordAudit(
        tx,
        'cohort_updated',
        { actorId, targetType: 'cohort', targetId: id, detail: { before, after: { ...input } } },
        ip
      )
      return { kind: 'ok' as const, cohort: row! }
    })
  } catch (e) {
    if (isDuplicateCohortName(e)) return { kind: 'duplicate' }
    throw e
  }
}

// ---------- จับคู่อาจารย์ ----------

export async function listCohortStudents(db: Db, cohortId: string): Promise<CohortStudent[]> {
  const advisor = aliasedTable(users, 'advisor')
  return db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: users.name,
      advisorId: students.advisorId,
      advisorName: advisor.name
    })
    .from(students)
    .innerJoin(users, eq(users.id, students.userId))
    .leftJoin(advisor, eq(advisor.id, students.advisorId))
    .where(eq(students.cohortId, cohortId))
    .orderBy(asc(students.studentCode))
}

// อาจารย์ที่ยังใช้งานอยู่เท่านั้น (ตัวเลือกในหน้าจับคู่)
export async function listActiveAdvisors(db: Db): Promise<AdvisorOption[]> {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.role, 'advisor'), eq(users.isActive, true)))
    .orderBy(asc(users.name))
}

export type AssignResult =
  | ({ kind: 'ok' } & AssignAdvisorResponse)
  | { kind: 'advisor_invalid' }
  | { kind: 'students_not_found' }

// จับคู่นักศึกษาหลายคนกับอาจารย์ 1 คนใน transaction เดียว
// audit หนึ่งแถวต่อนักศึกษาที่อาจารย์เปลี่ยนจริง: detail = { studentCode, fromAdvisorId, toAdvisorId }
export async function assignAdvisor(
  db: Db,
  input: AssignAdvisorInput,
  actorId: string,
  ip: string | null
): Promise<AssignResult> {
  return db.transaction(async (tx) => {
    // FOR SHARE กันอาจารย์ถูกปิดใช้งานหรือเปลี่ยน role ระหว่างบันทึก (การแก้ users ต้องรอ transaction นี้จบ)
    const [advisor] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.id, input.advisorId), eq(users.role, 'advisor'), eq(users.isActive, true))
      )
      .for('share')
    if (!advisor) return { kind: 'advisor_invalid' as const }

    // เรียงตาม id ตอนล็อก กัน deadlock เมื่อแอดมินสองคนจับคู่ชุดที่ทับกัน
    const rows = await tx
      .select({
        id: students.id,
        studentCode: students.studentCode,
        advisorId: students.advisorId
      })
      .from(students)
      .where(inArray(students.id, input.studentIds))
      .orderBy(asc(students.id))
      .for('update')
    if (rows.length !== input.studentIds.length) return { kind: 'students_not_found' as const }

    const toChange = rows.filter((r) => r.advisorId !== input.advisorId)
    if (toChange.length > 0) {
      await tx
        .update(students)
        .set({ advisorId: input.advisorId })
        .where(
          inArray(
            students.id,
            toChange.map((r) => r.id)
          )
        )
      for (const r of toChange) {
        await recordAudit(
          tx,
          'advisor_changed',
          {
            actorId,
            targetType: 'student',
            targetId: r.id,
            detail: {
              studentCode: r.studentCode,
              fromAdvisorId: r.advisorId,
              toAdvisorId: input.advisorId
            }
          },
          ip
        )
      }
    }
    return {
      kind: 'ok' as const,
      changed: toChange.length,
      unchanged: rows.length - toChange.length
    }
  })
}
