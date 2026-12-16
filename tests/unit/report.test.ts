import { describe, expect, it } from 'vitest'
import { buildReport, type ReportRow } from '../../server/services/reports'
import { buildSummary, type PresentationLogInput } from '../../server/services/presentation'
import {
  REPORT_TEXT_MAX,
  isReportEditable,
  reportUpdateSchema,
  type ReportCover
} from '../../shared/schemas/report'

const row: ReportRow = {
  id: 'r1',
  version: 2,
  status: 'draft',
  acknowledgement: null,
  conclusion: 'สรุป',
  updatedAt: new Date('2026-12-01T00:00:00Z')
}
const cover: ReportCover = {
  studentName: 'สมชาย',
  studentCode: '6501',
  position: null,
  cohortName: 'รุ่น 1',
  startDate: '2026-11-02',
  endDate: '2027-02-26',
  facultyName: '',
  departmentName: '',
  advisorName: null,
  company: null
}
const entry = (o: Partial<PresentationLogInput> & { workDate: string }): PresentationLogInput => ({
  hours: 8,
  did: 'งาน',
  learned: null,
  problem: null,
  isHighlight: false,
  tags: [],
  attachments: [],
  ...o
})

describe('RPT-1 buildReport', () => {
  it('ไม่มีบันทึก: เล่มว่างแต่ยังมีหน้าปกและช่องข้อความ', () => {
    const r = buildReport({ row, cover, summary: buildSummary([]) })
    expect(r).toMatchObject({
      version: 2,
      status: 'draft',
      editable: true,
      acknowledgement: '',
      conclusion: 'สรุป',
      totalHours: 0,
      weeks: [],
      skills: [],
      appendix: []
    })
    expect(r.updatedAt).toBe('2026-12-01T00:00:00.000Z')
  })

  it('จัดงานรายสัปดาห์ สกิล และใส่เฉพาะงานเด่นในภาคผนวก', () => {
    const summary = buildSummary([
      entry({ workDate: '2026-11-03', tags: ['Vue'] }),
      entry({
        workDate: '2026-11-04',
        hours: 4,
        tags: ['Vue', 'SQL'],
        isHighlight: true,
        attachments: [
          { id: 'a1', mime: 'image/png', sizeBytes: 10 },
          { id: 'a2', mime: 'application/pdf', sizeBytes: 10 }
        ]
      }),
      entry({ workDate: '2026-11-10' })
    ])
    const r = buildReport({ row: { ...row, status: 'submitted' }, cover, summary })
    expect(r.editable).toBe(false)
    expect(r.totalHours).toBe(20)
    expect(r.weeks.map((w) => [w.weekNumber, w.entries.length])).toEqual([
      [1, 2],
      [2, 1]
    ])
    expect(r.skills[0]).toMatchObject({ tag: 'Vue', hours: 12 })
    expect(r.appendix).toHaveLength(1)
    expect(r.appendix[0]!.workDate).toBe('2026-11-04')
    expect(r.appendix[0]!.images.map((i) => i.id)).toEqual(['a1'])
  })
})

describe('RPT-1 isReportEditable', () => {
  it('แก้ได้เฉพาะ draft และ revise', () => {
    expect(isReportEditable('draft')).toBe(true)
    expect(isReportEditable('revise')).toBe(true)
    expect(isReportEditable('submitted')).toBe(false)
    expect(isReportEditable('approved')).toBe(false)
  })
})

describe('RPT-1 reportUpdateSchema', () => {
  it('ตัดช่องว่างและรับบางช่อง', () => {
    expect(reportUpdateSchema.parse({ conclusion: '  ดี  ' })).toEqual({ conclusion: 'ดี' })
    expect(reportUpdateSchema.parse({ acknowledgement: '' })).toEqual({ acknowledgement: '' })
  })
  it('ปฏิเสธ studentId, field แปลก, body ว่าง, ข้อความยาวเกิน, ชนิดผิด', () => {
    expect(reportUpdateSchema.safeParse({ conclusion: 'x', studentId: 'abc' }).success).toBe(false)
    expect(reportUpdateSchema.safeParse({ status: 'approved' }).success).toBe(false)
    expect(reportUpdateSchema.safeParse({}).success).toBe(false)
    expect(
      reportUpdateSchema.safeParse({ conclusion: 'ก'.repeat(REPORT_TEXT_MAX + 1) }).success
    ).toBe(false)
    expect(reportUpdateSchema.safeParse({ conclusion: 5 }).success).toBe(false)
  })
})
