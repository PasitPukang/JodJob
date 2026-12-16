// ภาพรวมต่อรุ่นของแอดมิน (ADM-6) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// เงื่อนไขของแต่ละกลุ่มอยู่ที่ groupCondition ที่เดียว ใช้ทั้งนับในหน้าภาพรวมและกรองรายชื่อใน listUsers
// ตัวเลขกับรายชื่อจึงตรงกันเสมอ
import { and, count, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm'
import {
  MISSING_LOG_THRESHOLD,
  OVERVIEW_GROUPS,
  type AdminOverview,
  type OverviewGroup
} from '../../shared/schemas/overview'
import type { Db } from '../db'
import { cohorts, holidays, logEntries, reports, students, users } from '../db/schema'

// วันขาด = วันจันทร์ถึงศุกร์ตั้งแต่วันเริ่มรุ่นถึงวันนี้ (ไม่เกินวันจบรุ่น) ที่ไม่ใช่วันหยุด (SYS-3) และไม่มีบันทึก
// นิยามเดียวกับ countMissing ใน services/advisor.ts (integration test เทียบให้)
function missingDays(today: string): SQL {
  return sql`(
    select count(*) from ${cohorts},
      generate_series(${cohorts.startDate}, least(${cohorts.endDate}, ${today}::date), interval '1 day') as d
    where ${cohorts.id} = ${students.cohortId}
      and extract(isodow from d) < 6
      and not exists (select 1 from ${holidays} where ${holidays.date} = d::date)
      and not exists (
        select 1 from ${logEntries}
        where ${logEntries.studentId} = ${students.id} and ${logEntries.workDate} = d::date
      )
  )`
}

// สถานะของเล่มฉบับล่าสุด (version มากสุด) ไม่มีเล่มได้ null
const latestReportStatus = sql`(
  select ${reports.status} from ${reports}
  where ${reports.studentId} = ${students.id}
  order by ${reports.version} desc limit 1
)`

export function groupCondition(group: OverviewGroup, today: string): SQL {
  switch (group) {
    case 'no_advisor':
      return isNull(students.advisorId)
    case 'no_company':
      return isNull(students.companyId)
    case 'missing_logs':
      return sql`${missingDays(today)} > ${MISSING_LOG_THRESHOLD}`
    case 'report_none':
      return sql`${latestReportStatus} is null`
    default:
      return sql`${latestReportStatus} = ${group.slice('report_'.length)}`
  }
}

// นักศึกษาที่นับในภาพรวม: มีแถว students และบัญชียังเปิดใช้งาน (บัญชีที่ปิดแล้วไม่ต้องติดตาม แบบเดียวกับ ADV-1)
export const trackedStudent = and(isNotNull(students.id), eq(users.isActive, true))!

export async function getOverview(
  db: Db,
  cohortId: string,
  today: string
): Promise<AdminOverview | null> {
  const [cohort] = await db
    .select({
      id: cohorts.id,
      name: cohorts.name,
      startDate: cohorts.startDate,
      endDate: cohorts.endDate
    })
    .from(cohorts)
    .where(eq(cohorts.id, cohortId))
  if (!cohort) return null

  // ทุกกลุ่มนับใน query เดียวด้วย count(*) filter
  const groupCounts = Object.fromEntries(
    OVERVIEW_GROUPS.map((g) => [
      g,
      sql`count(*) filter (where ${groupCondition(g, today)})`.mapWith(Number)
    ])
  ) as Record<OverviewGroup, SQL<number>>
  const [row] = await db
    .select({ students: count(), ...groupCounts })
    .from(students)
    .innerJoin(users, eq(users.id, students.userId))
    .where(and(eq(students.cohortId, cohortId), trackedStudent))

  const { students: total, ...groups } = row!
  return { cohort, students: total, groups }
}
