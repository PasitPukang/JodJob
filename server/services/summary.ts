// สรุปปฏิทินบันทึก (LOG-3) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
import { asc, eq, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { cohorts, logEntries, students } from '../db/schema'
import type { LogSummary } from '../../shared/schemas/log'
import { workdaysBetween } from '../utils/workdays'
import { listHolidayDates } from './holidays'

// วันขาด = วันทำงานในช่วงฝึกงานที่ยังไม่มีบันทึก (ไม่นับวันหยุด SYS-3) ชั่วโมงสะสม SUM จากฐานข้อมูลตรงๆ
export async function getSummary(
  db: Db,
  studentId: string,
  today: string
): Promise<LogSummary | null> {
  const [range] = await db
    .select({ startDate: cohorts.startDate, endDate: cohorts.endDate })
    .from(students)
    .innerJoin(cohorts, eq(cohorts.id, students.cohortId))
    .where(eq(students.id, studentId))
  if (!range) return null

  const [{ total }] = (await db
    .select({ total: sql`coalesce(sum(${logEntries.hours}), 0)`.mapWith(Number) })
    .from(logEntries)
    .where(eq(logEntries.studentId, studentId))) as [{ total: number }]
  const logged = await db
    .select({ date: logEntries.workDate, hours: logEntries.hours })
    .from(logEntries)
    .where(eq(logEntries.studentId, studentId))
    .orderBy(asc(logEntries.workDate))

  const endDate = today < range.endDate ? today : range.endDate
  const days = workdaysBetween(
    range.startDate,
    endDate,
    await listHolidayDates(db, range.startDate, endDate)
  )
  const has = new Set(logged.map((l) => l.date))
  return {
    startDate: range.startDate,
    endDate,
    totalHours: total,
    workdays: days.length,
    logged,
    missing: days.filter((d) => !has.has(d))
  }
}
