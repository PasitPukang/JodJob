import { describe, expect, it } from 'vitest'
import {
  buildSummary,
  getBangkokWeekRange,
  type PresentationLogInput
} from '../../server/services/presentation'
import { highlightSchema } from '../../shared/schemas/presentation'

function makeEntry(
  overrides: Partial<PresentationLogInput> & { workDate: string }
): PresentationLogInput {
  return {
    hours: 8,
    did: 'ทำงานตามปกติ',
    learned: null,
    problem: null,
    isHighlight: false,
    tags: [],
    attachments: [],
    ...overrides
  }
}

describe('PRE-1 getBangkokWeekRange', () => {
  it('คำนวณสัปดาห์จันทร์–อาทิตย์ข้ามเดือนได้ถูกต้อง', () => {
    // 2026-11-30 (จันทร์) ถึง 2026-12-06 (อาทิตย์)
    expect(getBangkokWeekRange('2026-11-30')).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06'
    })
    expect(getBangkokWeekRange('2026-12-01')).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06'
    })
    expect(getBangkokWeekRange('2026-12-06')).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06'
    })
  })

  it('คำนวณสัปดาห์ข้ามปีและปีอธิกสุรทินได้ถูกต้อง', () => {
    // 2025-12-29 (จันทร์) ถึง 2026-01-04 (อาทิตย์)
    expect(getBangkokWeekRange('2025-12-31')).toEqual({
      weekStart: '2025-12-29',
      weekEnd: '2026-01-04'
    })
    expect(getBangkokWeekRange('2026-01-01')).toEqual({
      weekStart: '2025-12-29',
      weekEnd: '2026-01-04'
    })
    // 2026-12-28 (จันทร์) ถึง 2027-01-03 (อาทิตย์)
    expect(getBangkokWeekRange('2026-12-31')).toEqual({
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03'
    })
    expect(getBangkokWeekRange('2027-01-03')).toEqual({
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03'
    })
    expect(getBangkokWeekRange('2027-01-04')).toEqual({
      weekStart: '2027-01-04',
      weekEnd: '2027-01-10'
    })
    // ปีอธิกสุรทิน ก.พ. -> มี.ค. 2024
    expect(getBangkokWeekRange('2024-02-29')).toEqual({
      weekStart: '2024-02-26',
      weekEnd: '2024-03-03'
    })
  })
})

describe('PRE-1 buildSummary', () => {
  it('คืนค่าเริ่มต้นเมื่อไม่มีบันทึก และไม่แก้ไข array ต้นฉบับ', () => {
    const input: PresentationLogInput[] = []
    expect(buildSummary(input)).toEqual({
      totalHours: 0,
      totalLogs: 0,
      weeks: [],
      skills: [],
      highlights: [],
      learnings: [],
      problems: []
    })
  })

  it('จัดกลุ่มสัปดาห์ข้ามเดือนและข้ามปี (เริ่มวันจันทร์) พร้อมเรียงลำดับตามเวลา', () => {
    const entries = [
      makeEntry({ workDate: '2027-01-04', hours: 8, did: 'สัปดาห์ใหม่ปีใหม่' }),
      makeEntry({ workDate: '2026-12-31', hours: 6.5, did: 'วันสิ้นปี' }),
      makeEntry({ workDate: '2026-12-01', hours: 8, did: 'ต้นธันวา' }),
      makeEntry({ workDate: '2027-01-01', hours: 4, did: 'วันขึ้นปีใหม่' }),
      makeEntry({ workDate: '2026-11-30', hours: 7.25, did: 'ปลายพฤศจิกา' })
    ]
    const snapshot = entries.map((e) => e.workDate)
    const summary = buildSummary(entries)

    // ไม่แก้ลำดับของ input
    expect(entries.map((e) => e.workDate)).toEqual(snapshot)
    expect(summary.totalLogs).toBe(5)
    expect(summary.totalHours).toBe(33.75)
    expect(summary.weeks).toHaveLength(3)

    expect(summary.weeks[0]).toMatchObject({
      weekNumber: 1,
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
      totalHours: 15.25
    })
    expect(summary.weeks[0]!.entries.map((e) => e.workDate)).toEqual(['2026-11-30', '2026-12-01'])

    expect(summary.weeks[1]).toMatchObject({
      weekNumber: 2,
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03',
      totalHours: 10.5
    })
    expect(summary.weeks[1]!.entries.map((e) => e.workDate)).toEqual(['2026-12-31', '2027-01-01'])

    expect(summary.weeks[2]).toMatchObject({
      weekNumber: 3,
      weekStart: '2027-01-04',
      weekEnd: '2027-01-10',
      totalHours: 8
    })
    expect(summary.weeks[2]!.entries.map((e) => e.workDate)).toEqual(['2027-01-04'])
  })

  it('รวมชั่วโมงต่อแท็กสกิลและเรียงจากมากไปน้อย (เท่ากันเรียงตามชื่อ)', () => {
    const summary = buildSummary([
      makeEntry({ workDate: '2026-12-14', hours: 8, tags: ['Vue', 'SQL', 'Vue'] }),
      makeEntry({ workDate: '2026-12-15', hours: 4.5, tags: ['SQL', 'TypeScript'] }),
      makeEntry({ workDate: '2026-12-16', hours: 8, tags: ['Nuxt'] })
    ])

    expect(summary.skills).toEqual([
      { tag: 'SQL', hours: 12.5, count: 2 },
      { tag: 'Nuxt', hours: 8, count: 1 },
      { tag: 'Vue', hours: 8, count: 1 },
      { tag: 'TypeScript', hours: 4.5, count: 1 }
    ])
  })

  it('ดึงเฉพาะงานเด่น (isHighlight) พร้อม URL รูปแนบ และรวมปัญหา/สิ่งที่เรียนรู้', () => {
    const summary = buildSummary([
      makeEntry({
        workDate: '2026-12-14',
        isHighlight: false,
        did: 'งานทั่วไป',
        learned: '  รู้จัก Drizzle  ',
        problem: '   ',
        attachments: [{ id: 'att-0', mime: 'image/png', sizeBytes: 100 }]
      }),
      makeEntry({
        workDate: '2026-12-15',
        isHighlight: true,
        did: 'ส่งมอบหน้า Dashboard',
        learned: 'ใช้ Nuxt UI ทำตาราง',
        problem: 'ติดปัญหา timezone UTC vs Bangkok',
        tags: ['Vue'],
        attachments: [
          { id: 'att-1', mime: 'image/webp', sizeBytes: 2048 },
          { id: 'att-2', mime: 'application/pdf', sizeBytes: 4096 }
        ]
      })
    ])

    expect(summary.highlights).toHaveLength(1)
    expect(summary.highlights[0]).toEqual({
      workDate: '2026-12-15',
      hours: 8,
      did: 'ส่งมอบหน้า Dashboard',
      learned: 'ใช้ Nuxt UI ทำตาราง',
      problem: 'ติดปัญหา timezone UTC vs Bangkok',
      tags: ['Vue'],
      images: [{ id: 'att-1', mime: 'image/webp', sizeBytes: 2048, url: '/api/attachments/att-1' }],
      attachments: [
        { id: 'att-1', mime: 'image/webp', sizeBytes: 2048, url: '/api/attachments/att-1' },
        { id: 'att-2', mime: 'application/pdf', sizeBytes: 4096, url: '/api/attachments/att-2' }
      ]
    })

    expect(summary.learnings).toEqual([
      { workDate: '2026-12-14', text: 'รู้จัก Drizzle' },
      { workDate: '2026-12-15', text: 'ใช้ Nuxt UI ทำตาราง' }
    ])
    expect(summary.problems).toEqual([
      { workDate: '2026-12-15', text: 'ติดปัญหา timezone UTC vs Bangkok' }
    ])
  })
})

describe('PRE-1 highlightSchema', () => {
  it('รับเฉพาะ boolean isHighlight', () => {
    expect(highlightSchema.parse({ isHighlight: true })).toEqual({ isHighlight: true })
    expect(highlightSchema.parse({ isHighlight: false })).toEqual({ isHighlight: false })
    expect(highlightSchema.safeParse({}).success).toBe(false)
    expect(highlightSchema.safeParse({ isHighlight: 'true' }).success).toBe(false)
  })
})
