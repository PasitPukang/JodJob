import { describe, expect, it } from 'vitest'
import {
  REPORT_TRANSITIONS,
  nextReportStatus,
  type ReportAction
} from '../../server/services/reports'
import {
  REPORT_COMMENT_MAX,
  REPORT_STATUS_LABEL,
  reportIdSchema,
  reportReviewSchema,
  type ReportStatus
} from '../../shared/schemas/report'

const statuses: ReportStatus[] = ['draft', 'submitted', 'revise', 'approved']
const actions: ReportAction[] = ['submit', 'revise', 'approved']

// ทรานซิชันที่ถูกทั้งหมด อย่างอื่นต้องได้ null (route ตอบ 409)
const allowed: Record<string, ReportStatus> = {
  'draft:submit': 'submitted',
  'revise:submit': 'submitted',
  'submitted:revise': 'revise',
  'submitted:approved': 'approved'
}

describe('RPT-3 state machine', () => {
  for (const from of statuses) {
    for (const action of actions) {
      const expected = allowed[`${from}:${action}`] ?? null
      it(`${from} + ${action} -> ${expected ?? 'ปฏิเสธ'}`, () => {
        expect(nextReportStatus(from, action)).toBe(expected)
      })
    }
  }

  it('approved ไปต่อไม่ได้ทุก action (อนุมัติแล้วแก้ไม่ได้)', () => {
    expect(actions.map((a) => nextReportStatus('approved', a))).toEqual([null, null, null])
  })

  it('ไม่มีทางข้ามจาก draft ไป approved/revise ตรงๆ', () => {
    expect(nextReportStatus('draft', 'approved')).toBeNull()
    expect(nextReportStatus('draft', 'revise')).toBeNull()
    expect(Object.keys(REPORT_TRANSITIONS).sort()).toEqual(['approved', 'revise', 'submit'])
  })

  it('มีป้ายสถานะภาษาไทยครบทุกสถานะ', () => {
    expect(statuses.map((s) => REPORT_STATUS_LABEL[s])).toEqual([
      'ฉบับร่าง',
      'ส่งแล้วรอตรวจ',
      'ส่งกลับให้แก้',
      'อนุมัติแล้ว'
    ])
  })
})

describe('RPT-3 reportReviewSchema', () => {
  it('อนุมัติ: ไม่ใส่คอมเมนต์ได้ และ trim คอมเมนต์', () => {
    expect(reportReviewSchema.parse({ decision: 'approved' })).toEqual({ decision: 'approved' })
    expect(reportReviewSchema.parse({ decision: 'approved', comment: '  ดีมาก ' })).toEqual({
      decision: 'approved',
      comment: 'ดีมาก'
    })
  })

  it('ส่งกลับ: ต้องมีคอมเมนต์ที่ไม่ใช่ช่องว่าง', () => {
    expect(reportReviewSchema.safeParse({ decision: 'revise', comment: 'แก้บทสรุป' }).success).toBe(
      true
    )
    for (const comment of [undefined, '', '   ']) {
      const r = reportReviewSchema.safeParse({ decision: 'revise', comment })
      expect(r.success).toBe(false)
      expect(r.error?.issues[0]?.path).toEqual(['comment'])
    }
  })

  it('ปฏิเสธ decision อื่น คอมเมนต์ยาวเกิน field แปลก และ body ที่ไม่ใช่ object', () => {
    const bad: unknown[] = [
      { decision: 'submitted', comment: 'x' },
      { decision: 'draft' },
      {},
      { decision: 'approved', comment: 'ก'.repeat(REPORT_COMMENT_MAX + 1) },
      { decision: 'approved', comment: 5 },
      { decision: 'approved', status: 'approved' },
      { decision: 'approved', reportId: '00000000-0000-4000-8000-000000000000' },
      undefined,
      'approved'
    ]
    for (const b of bad) expect(reportReviewSchema.safeParse(b).success).toBe(false)
    expect(
      reportReviewSchema.safeParse({
        decision: 'revise',
        comment: 'ก'.repeat(REPORT_COMMENT_MAX)
      }).success
    ).toBe(true)
  })

  it('reportIdSchema รับเฉพาะ uuid', () => {
    expect(reportIdSchema.safeParse('2b0f8a1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b').success).toBe(true)
    for (const v of ['1', "' or 1=1", '', undefined]) {
      expect(reportIdSchema.safeParse(v).success).toBe(false)
    }
  })
})
