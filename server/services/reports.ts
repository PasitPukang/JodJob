// รูปเล่มฉบับร่าง (RPT-1) buildReport() เป็นฟังก์ชันล้วนที่ใช้ buildSummary() ของ PRE-1
// เก็บใน DB แค่ acknowledgement/conclusion/version/status ส่วนเนื้อหาเล่มคำนวณจากบันทึกล่าสุดทุกครั้งที่อ่าน
//
// กติกา version: นักศึกษาหนึ่งคนมี "ฉบับล่าสุด" (version สูงสุด)
// - สร้างเล่ม: ถ้าฉบับล่าสุดเป็น draft/revise คืนฉบับนั้น ไม่สร้างแถวใหม่ ไม่งั้นสร้าง version + 1 (ครั้งแรก = 1)
// - แก้เล่ม: อัปเดตแถวเดิม เฉพาะ draft/revise ส่วน submitted/approved แก้ไม่ได้ (locked)
// กันกดซ้ำ: ล็อกแถว students ของตัวเอง (FOR UPDATE) ก่อนอ่านและสร้าง ทำให้คำขอพร้อมกันเรียงคิวกัน
import { alias } from 'drizzle-orm/pg-core'
import { desc, eq } from 'drizzle-orm'
import type { Db } from '../db'
import { cohorts, companies, reports, students, users } from '../db/schema'
import {
  isReportEditable,
  type ReportBook,
  type ReportCover,
  type ReportStatus,
  type ReportUpdateBody
} from '../../shared/schemas/report'
import type { PresentationSummary } from '../../shared/schemas/presentation'
import { recordAudit } from './audit'
import { getPresentationSummary } from './presentation'
import { getSettings } from './settings'
import { isUniqueViolation } from './slots'

export const REPORT_VERSION_UNIQUE = 'reports_student_id_version_unique'

export interface ReportRow {
  id: string
  version: number
  status: ReportStatus
  acknowledgement: string | null
  conclusion: string | null
  updatedAt: Date
}

export interface ReportBuildInput {
  row: ReportRow
  cover: ReportCover
  summary: PresentationSummary
}

/**
 * ประกอบเล่มจากข้อมูลที่โหลดมาแล้ว (ฟังก์ชันล้วน ไม่พึ่ง DB)
 * ภาคผนวก = งานเด่น (is_highlight) พร้อมรูป จาก buildSummary() ส่วนงานรายสัปดาห์และสกิลมาจากสรุปเดียวกัน
 */
export function buildReport({ row, cover, summary }: ReportBuildInput): ReportBook {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    editable: isReportEditable(row.status),
    updatedAt: row.updatedAt.toISOString(),
    acknowledgement: row.acknowledgement ?? '',
    conclusion: row.conclusion ?? '',
    cover,
    totalHours: summary.totalHours,
    totalLogs: summary.totalLogs,
    weeks: summary.weeks,
    skills: summary.skills,
    appendix: summary.highlights
  }
}

const reportColumns = {
  id: reports.id,
  version: reports.version,
  status: reports.status,
  acknowledgement: reports.acknowledgement,
  conclusion: reports.conclusion,
  updatedAt: reports.updatedAt
}

// ฉบับล่าสุดของนักศึกษา (version สูงสุด) tx ใช้ FOR UPDATE เมื่อ lock = true
async function latestRow(db: Db, studentId: string, lock = false): Promise<ReportRow | null> {
  const q = db
    .select(reportColumns)
    .from(reports)
    .where(eq(reports.studentId, studentId))
    .orderBy(desc(reports.version))
    .limit(1)
  const [row] = await (lock ? q.for('update') : q)
  return row ?? null
}

async function loadCover(db: Db, studentId: string): Promise<ReportCover | null> {
  const advisor = alias(users, 'advisor')
  const [s] = await db
    .select({
      studentName: users.name,
      studentCode: students.studentCode,
      position: students.position,
      cohortName: cohorts.name,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate,
      advisorName: advisor.name,
      companyName: companies.name,
      companyAddress: companies.address
    })
    .from(students)
    .innerJoin(users, eq(users.id, students.userId))
    .innerJoin(cohorts, eq(cohorts.id, students.cohortId))
    .leftJoin(advisor, eq(advisor.id, students.advisorId))
    .leftJoin(companies, eq(companies.id, students.companyId))
    .where(eq(students.id, studentId))
  if (!s) return null
  const settings = await getSettings(db)
  return {
    studentName: s.studentName,
    studentCode: s.studentCode,
    position: s.position,
    cohortName: s.cohortName,
    startDate: s.startDate,
    endDate: s.endDate,
    facultyName: settings.facultyName,
    departmentName: settings.departmentName,
    advisorName: s.advisorName,
    company: s.companyName ? { name: s.companyName, address: s.companyAddress } : null
  }
}

async function assemble(db: Db, studentId: string, row: ReportRow): Promise<ReportBook> {
  const cover = await loadCover(db, studentId)
  // students ถูกอ้างจาก reports (restrict) จึงไม่หายไปขณะมีเล่ม
  if (!cover) throw new Error('student not found')
  return buildReport({ row, cover, summary: await getPresentationSummary(db, studentId) })
}

// อ่านฉบับล่าสุด (null = ยังไม่เคยสร้างเล่ม)
export async function getReport(db: Db, studentId: string): Promise<ReportBook | null> {
  const row = await latestRow(db, studentId)
  return row ? assemble(db, studentId, row) : null
}

// locked = ฉบับล่าสุดส่งแล้วหรืออนุมัติแล้ว สร้างใหม่ไม่ได้ ต้องรออาจารย์ส่งกลับ (revise) เท่านั้น
export type CreateReportResult = { created: boolean; report: ReportBook } | { locked: true }

export async function createReportDraft(
  db: Db,
  studentId: string,
  actorId: string,
  ip: string | null
): Promise<CreateReportResult | null> {
  const outcome = await db
    .transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: students.id })
        .from(students)
        .where(eq(students.id, studentId))
        .for('update')
      if (!locked) return null
      const latest = await latestRow(tx as unknown as Db, studentId)
      if (latest && isReportEditable(latest.status)) return { created: false, row: latest }
      if (latest) return { locked: true as const }
      // ไม่มีฉบับเดิมเลยจึงเป็น version 1 (version ถัดไปไม่เกิดจากการกดสร้าง)
      const version = 1
      const [row] = await tx.insert(reports).values({ studentId, version }).returning(reportColumns)
      await recordAudit(
        tx,
        'report_created',
        { actorId, targetType: 'report', targetId: row!.id, detail: { version } },
        ip
      )
      return { created: true, row: row! }
    })
    .catch(async (e) => {
      // ปกติไม่เกิดเพราะล็อกแถว students แล้ว เป็นด่านสุดท้ายถ้ามีคำขอหลุดมาชนกัน
      if (!isUniqueViolation(e, REPORT_VERSION_UNIQUE)) throw e
      const row = await latestRow(db, studentId)
      return row ? { created: false, row } : null
    })
  if (!outcome) return null
  if ('locked' in outcome) return { locked: true }
  return { created: outcome.created, report: await assemble(db, studentId, outcome.row) }
}

export type UpdateReportResult =
  { kind: 'ok'; report: ReportBook } | { kind: 'not_found' } | { kind: 'locked' }

export async function updateReportDraft(
  db: Db,
  studentId: string,
  actorId: string,
  input: ReportUpdateBody,
  ip: string | null
): Promise<UpdateReportResult> {
  const result = await db.transaction(async (tx) => {
    const latest = await latestRow(tx as unknown as Db, studentId, true)
    if (!latest) return { kind: 'not_found' as const }
    if (!isReportEditable(latest.status)) return { kind: 'locked' as const }
    // ข้อความว่างเก็บเป็น null
    const set: Partial<Record<'acknowledgement' | 'conclusion', string | null>> = {}
    if (input.acknowledgement !== undefined) set.acknowledgement = input.acknowledgement || null
    if (input.conclusion !== undefined) set.conclusion = input.conclusion || null
    const [row] = await tx
      .update(reports)
      .set(set)
      .where(eq(reports.id, latest.id))
      .returning(reportColumns)
    await recordAudit(
      tx,
      'report_updated',
      {
        actorId,
        targetType: 'report',
        targetId: latest.id,
        detail: { version: latest.version, fields: Object.keys(set) }
      },
      ip
    )
    return { kind: 'ok' as const, row: row! }
  })
  if (result.kind !== 'ok') return result
  return { kind: 'ok', report: await assemble(db, studentId, result.row) }
}
