// หน้าภาพรวมของแอดมิน (ADM-6) ใช้ร่วมกันทั้งหน้า /admin, ตัวกรองหน้า /admin/users และ server
// สัญญา API ดู docs/api/admin-overview.md
import { z } from 'zod'

// ขาดบันทึก "เกิน" 3 วันทำงาน = วันขาดสะสมในช่วงฝึกงาน > 3 (นิยามวันขาดเดียวกับ countMissing ของ ADV-1)
export const MISSING_LOG_THRESHOLD = 3

export const REPORT_GROUPS = [
  'report_none',
  'report_draft',
  'report_submitted',
  'report_revise',
  'report_approved'
] as const

// กลุ่มที่กดจากหน้าภาพรวมไปกรองรายชื่อในหน้า /admin/users ได้
export const OVERVIEW_GROUPS = [
  'no_advisor',
  'no_company',
  'missing_logs',
  ...REPORT_GROUPS
] as const
export type OverviewGroup = (typeof OVERVIEW_GROUPS)[number]

export const GROUP_LABEL: Record<OverviewGroup, string> = {
  no_advisor: 'ยังไม่มีอาจารย์',
  no_company: 'ยังไม่มีบริษัท',
  missing_logs: `ขาดบันทึกเกิน ${MISSING_LOG_THRESHOLD} วันทำงาน`,
  report_none: 'ยังไม่เริ่มเล่ม',
  report_draft: 'เล่มฉบับร่าง',
  report_submitted: 'เล่มรออาจารย์ตรวจ',
  report_revise: 'เล่มต้องแก้',
  report_approved: 'เล่มอนุมัติแล้ว'
}

export const overviewQuerySchema = z.object({
  cohortId: z.uuid({ error: 'รุ่นไม่ถูกต้อง' })
})

export interface AdminOverview {
  cohort: { id: string; name: string; startDate: string; endDate: string }
  // นับเฉพาะบัญชีนักศึกษาที่เปิดใช้งาน
  students: number
  groups: Record<OverviewGroup, number>
}
