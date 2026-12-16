// Zod schema และชนิดข้อมูลของสรุปงานพรีเซ็น (PRE-1) ใช้ร่วมกันทั้งหน้า /student/presentation และ server
// สัญญา API ดู docs/api/presentation.md
import { z } from 'zod'

export const highlightSchema = z.object({
  isHighlight: z.boolean({ error: 'กรุณาระบุสถานะติดดาว' })
})

export type HighlightInput = z.input<typeof highlightSchema>
export type HighlightBody = z.output<typeof highlightSchema>

export interface HighlightResponse {
  workDate: string
  isHighlight: boolean
}

export interface PresentationAttachment {
  id: string
  mime: string
  sizeBytes: number
  url: string
}

export interface PresentationLogItem {
  workDate: string
  hours: number
  did: string
  learned: string | null
  problem: string | null
  isHighlight: boolean
  tags: string[]
  attachments: PresentationAttachment[]
}

export interface PresentationWeek {
  weekNumber: number
  weekStart: string
  weekEnd: string
  totalHours: number
  entries: PresentationLogItem[]
}

export interface PresentationSkill {
  tag: string
  hours: number
  count: number
}

export interface PresentationHighlight {
  workDate: string
  hours: number
  did: string
  learned: string | null
  problem: string | null
  tags: string[]
  images: PresentationAttachment[]
  attachments: PresentationAttachment[]
}

export interface PresentationReflection {
  workDate: string
  text: string
}

export interface PresentationSummary {
  totalHours: number
  totalLogs: number
  weeks: PresentationWeek[]
  skills: PresentationSkill[]
  highlights: PresentationHighlight[]
  learnings: PresentationReflection[]
  problems: PresentationReflection[]
}
