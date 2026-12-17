// Zod schema และชนิดข้อมูลของรูปเล่มฉบับร่าง (RPT-1) ใช้ร่วมกันทั้งหน้า /student/report และ server
// สัญญา API ดู docs/api/reports.md
import { z } from 'zod'
import type { PresentationHighlight, PresentationSkill, PresentationWeek } from './presentation'

export const REPORT_TEXT_MAX = 5000

const reportText = (label: string) =>
  z
    .string({ error: `${label}ต้องเป็นข้อความ` })
    .trim()
    .max(REPORT_TEXT_MAX, { error: `${label}ยาวเกิน ${REPORT_TEXT_MAX} ตัวอักษร` })

// PUT /api/me/report ส่งเฉพาะช่องที่แก้ ต้องมีอย่างน้อย 1 ช่อง ไม่รับ studentId หรือ field อื่น
export const reportUpdateSchema = z
  .strictObject({
    acknowledgement: reportText('กิตติกรรมประกาศ').optional(),
    conclusion: reportText('บทสรุป').optional()
  })
  .refine((v) => v.acknowledgement !== undefined || v.conclusion !== undefined, {
    error: 'ไม่มีข้อมูลที่ต้องแก้'
  })

export type ReportUpdateInput = z.input<typeof reportUpdateSchema>
export type ReportUpdateBody = z.output<typeof reportUpdateSchema>

// วันที่แบบไทย (พ.ศ.) เช่น "2 พ.ย. 2569" ใช้ทั้ง preview และไฟล์ export ให้ตรงกัน
const thaiDateFmt = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeZone: 'Asia/Bangkok'
})
export const formatThaiDate = (d: string): string =>
  thaiDateFmt.format(new Date(`${d}T12:00:00+07:00`))

export type ReportStatus = 'draft' | 'submitted' | 'revise' | 'approved'

// แก้ได้เฉพาะ draft และ revise (submitted/approved แก้ไม่ได้)
export const isReportEditable = (status: ReportStatus): boolean =>
  status === 'draft' || status === 'revise'

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  draft: 'ฉบับร่าง',
  submitted: 'ส่งแล้วรอตรวจ',
  revise: 'ส่งกลับให้แก้',
  approved: 'อนุมัติแล้ว'
}

// ---------- ส่งเล่มและตรวจเล่ม (RPT-3) ----------

export const REPORT_COMMENT_MAX = 2000

export const reportIdSchema = z.uuid({ error: 'รหัสเล่มไม่ถูกต้อง' })

// POST /api/advisor/reports/:id/review ส่งกลับ (revise) ต้องมีคอมเมนต์ ส่วนอนุมัติใส่หรือไม่ใส่ก็ได้
export const reportReviewSchema = z
  .strictObject({
    decision: z.enum(['revise', 'approved'], { error: 'ผลการตรวจไม่ถูกต้อง' }),
    comment: z
      .string({ error: 'คอมเมนต์ต้องเป็นข้อความ' })
      .trim()
      .max(REPORT_COMMENT_MAX, { error: `คอมเมนต์ยาวเกิน ${REPORT_COMMENT_MAX} ตัวอักษร` })
      .optional()
  })
  .refine((v) => v.decision !== 'revise' || !!v.comment, {
    path: ['comment'],
    error: 'กรุณาเขียนคอมเมนต์ว่าต้องแก้อะไร'
  })

export type ReportReviewInput = z.input<typeof reportReviewSchema>
export type ReportReviewBody = z.output<typeof reportReviewSchema>
export type ReportDecision = ReportReviewBody['decision']

export interface ReportReview {
  id: string
  decision: ReportDecision
  comment: string | null
  reviewerName: string
  createdAt: string
}

export interface ReportCover {
  studentName: string
  studentCode: string
  position: string | null
  cohortName: string
  startDate: string
  endDate: string
  facultyName: string
  departmentName: string
  advisorName: string | null
  company: { name: string; address: string | null } | null
}

// คำนวณจากบันทึกล่าสุดทุกครั้งที่อ่าน ไม่เก็บใน DB (เก็บแค่ acknowledgement/conclusion/version/status)
export interface ReportBook {
  id: string
  version: number
  status: ReportStatus
  editable: boolean
  updatedAt: string
  acknowledgement: string
  conclusion: string
  cover: ReportCover
  totalHours: number
  totalLogs: number
  weeks: PresentationWeek[]
  skills: PresentationSkill[]
  appendix: PresentationHighlight[]
  // ผลตรวจล่าสุดของอาจารย์ (RPT-3) null = ยังไม่เคยตรวจ
  latestReview: ReportReview | null
}

export interface ReportResponse {
  report: ReportBook | null
}

// คิวตรวจของอาจารย์: เล่มสถานะ submitted ของนักศึกษาที่ดูแล
export interface AdvisorReportQueueItem {
  id: string
  version: number
  studentId: string
  studentName: string
  studentCode: string
  submittedAt: string
}

export interface AdvisorReportQueueResponse {
  reports: AdvisorReportQueueItem[]
}

// เล่มหนึ่งเล่มสำหรับอาจารย์ พร้อมประวัติการตรวจ (ใหม่สุดก่อน)
export interface AdvisorReportDetail {
  report: ReportBook
  reviews: ReportReview[]
}
