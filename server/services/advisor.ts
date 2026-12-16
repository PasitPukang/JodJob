// หน้าอาจารย์ติดตามนักศึกษา (ADV-1) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
import { and, eq, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { cohorts, logEntries, students, users } from '../db/schema'
import type { AdvisorStudent, AdvisorStudentDetail } from '../../shared/schemas/advisor'
import type { LogResponse } from '../../shared/schemas/log'
import { workdaysBetween } from '../utils/workdays'
import { listHolidayDates } from './holidays'
import { getLog } from './logs'
import { getSummary } from './summary'

// วันขาด = วันทำงานในช่วงฝึกงาน (วันเริ่มรุ่นถึงวันนี้ ไม่เกินวันจบรุ่น) ที่ยังไม่มีบันทึก
// นิยามเดียวกับ getSummary (LOG-3) บันทึกที่อยู่นอกช่วงหรือวันเสาร์อาทิตย์ไม่นับเป็นวันที่เขียนแล้ว
// วันหยุด (SYS-3) ไม่นับเป็นวันทำงาน ต้องตรงกับ missingDays ใน services/overview.ts
export function countMissing(
  startDate: string,
  endDate: string,
  today: string,
  loggedDates: string[],
  holidays: ReadonlySet<string> = new Set()
): { workdays: number; missingDays: number } {
  const days = workdaysBetween(startDate, today < endDate ? today : endDate, holidays)
  const has = new Set(loggedDates)
  return { workdays: days.length, missingDays: days.filter((d) => !has.has(d)).length }
}

// ขาดมากสุดก่อน เท่ากันเรียงตามรหัสนักศึกษา
export function sortByMissing(rows: AdvisorStudent[]): AdvisorStudent[] {
  return [...rows].sort(
    (a, b) => b.missingDays - a.missingDays || a.studentCode.localeCompare(b.studentCode)
  )
}

// นักศึกษาที่ advisor_id = อาจารย์คนนี้ ใน query เดียว (JOIN + GROUP BY ไม่ N+1)
export async function listAdvisedStudents(
  db: Db,
  advisorId: string,
  today: string
): Promise<AdvisorStudent[]> {
  const rows = await db
    .select({
      id: students.id,
      name: users.name,
      studentCode: students.studentCode,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate,
      totalHours: sql`coalesce(sum(${logEntries.hours}), 0)`.mapWith(Number),
      loggedDates: sql<
        string[]
      >`coalesce(array_agg(${logEntries.workDate}::text) filter (where ${logEntries.id} is not null), '{}')`
    })
    .from(students)
    .innerJoin(users, eq(users.id, students.userId))
    .innerJoin(cohorts, eq(cohorts.id, students.cohortId))
    .leftJoin(logEntries, eq(logEntries.studentId, students.id))
    // บัญชีที่ถูกปิดใช้งานไม่ต้องติดตามแล้ว
    .where(and(eq(students.advisorId, advisorId), eq(users.isActive, true)))
    .groupBy(students.id, users.name, cohorts.startDate, cohorts.endDate)

  // วันหยุดของทุกคนใน query เดียว: ตั้งแต่วันเริ่มรุ่นที่เก่าสุดถึงวันนี้
  const earliest = rows.reduce((m, r) => (r.startDate < m ? r.startDate : m), today)
  const holidays = rows.length ? await listHolidayDates(db, earliest, today) : new Set<string>()
  return sortByMissing(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      studentCode: r.studentCode,
      totalHours: r.totalHours,
      lastLogDate: r.loggedDates.reduce<string | null>((m, d) => (m && m > d ? m : d), null),
      ...countMissing(r.startDate, r.endDate, today, r.loggedDates, holidays)
    }))
  )
}

// เช็กความเป็นเจ้าของใน query เดียวกับที่ดึงข้อมูล: นักศึกษาไม่ได้อยู่ในความดูแลของอาจารย์คนนี้ = null
// route แปลง null เป็น 403 การรวมไว้ที่นี่ทำให้ integration test จับได้ถ้า guard หายไป
async function getAdvisedHeader(db: Db, advisorId: string, studentId: string) {
  const [row] = await db
    .select({ id: students.id, name: users.name, studentCode: students.studentCode })
    .from(students)
    .innerJoin(users, eq(users.id, students.userId))
    .where(and(eq(students.id, studentId), eq(students.advisorId, advisorId)))
  return row ?? null
}

export async function getAdvisedStudentDetail(
  db: Db,
  advisorId: string,
  studentId: string,
  today: string
): Promise<AdvisorStudentDetail | null> {
  const student = await getAdvisedHeader(db, advisorId, studentId)
  if (!student) return null
  const summary = await getSummary(db, studentId, today)
  return summary ? { student, summary } : null
}

export async function getAdvisedStudentLog(
  db: Db,
  advisorId: string,
  studentId: string,
  workDate: string
): Promise<LogResponse | null> {
  if (!(await getAdvisedHeader(db, advisorId, studentId))) return null
  return { entry: await getLog(db, studentId, workDate) }
}
