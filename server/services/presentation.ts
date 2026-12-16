// สรุปงานพรีเซ็น (PRE-1) แยกฟังก์ชันล้วน buildSummary() ให้ RPT-1 ใช้ต่อและ test ได้โดยไม่ต้องพึ่ง DB
import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Db } from '../db'
import { attachments, logEntries, logEntryTags, tags } from '../db/schema'
import { LOG_TIME_ZONE, todayInBangkok } from '../../shared/schemas/log'
import type {
  HighlightResponse,
  PresentationAttachment,
  PresentationHighlight,
  PresentationLogItem,
  PresentationReflection,
  PresentationSkill,
  PresentationSummary,
  PresentationWeek
} from '../../shared/schemas/presentation'

export interface PresentationLogInput {
  workDate: string
  hours: number
  did: string
  learned: string | null
  problem: string | null
  isHighlight: boolean
  tags: string[]
  attachments: { id: string; mime: string; sizeBytes: number }[]
}

const WEEKDAY_OFFSET: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6
}

const WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: LOG_TIME_ZONE,
  weekday: 'short'
})

const roundHours = (hours: number) => Math.round(hours * 100) / 100

/**
 * หาวันจันทร์ (weekStart) และวันอาทิตย์ (weekEnd) ของสัปดาห์ที่มี workDate ตามเวลาไทย (Asia/Bangkok)
 * ใช้เวลาเที่ยงวัน +07:00 เพื่อให้วันตรงกับปฏิทินไทยไม่ว่าเครื่องเซิร์ฟเวอร์จะอยู่ timezone ใด
 */
export function getBangkokWeekRange(workDate: string): { weekStart: string; weekEnd: string } {
  const current = new Date(`${workDate}T12:00:00+07:00`)
  const offset = WEEKDAY_OFFSET[WEEKDAY_FORMATTER.format(current)] ?? 0
  const monday = new Date(current.getTime() - offset * 86_400_000)
  const sunday = new Date(monday.getTime() + 6 * 86_400_000)
  return {
    weekStart: todayInBangkok(monday),
    weekEnd: todayInBangkok(sunday)
  }
}

function toPresentationAttachment(a: {
  id: string
  mime: string
  sizeBytes: number
}): PresentationAttachment {
  return {
    id: a.id,
    mime: a.mime,
    sizeBytes: a.sizeBytes,
    url: `/api/attachments/${a.id}`
  }
}

/**
 * สร้างสรุปงานพรีเซ็นจากรายการบันทึก (ฟังก์ชันล้วน ไม่แก้ input และไม่พึ่ง DB)
 * - จัดกลุ่มรายสัปดาห์ตามเวลาไทย (เริ่มวันจันทร์) เรียงจากสัปดาห์แรกไปล่าสุด
 * - รวมชั่วโมงต่อแท็ก เรียงจากชั่วโมงมากไปน้อย
 * - ดึงบันทึกที่ติดดาว (isHighlight) พร้อมรูปแนบ (/api/attachments/[id])
 * - รวมรายการปัญหาและสิ่งที่เรียนรู้จากช่อง problem / learned
 */
export function buildSummary(entries: PresentationLogInput[]): PresentationSummary {
  const sorted = [...entries].sort((a, b) => a.workDate.localeCompare(b.workDate))

  const weekMap = new Map<
    string,
    { weekStart: string; weekEnd: string; entries: PresentationLogItem[] }
  >()
  const skillMap = new Map<string, { hours: number; count: number }>()
  const highlights: PresentationHighlight[] = []
  const learnings: PresentationReflection[] = []
  const problems: PresentationReflection[] = []

  let totalHours = 0

  for (const entry of sorted) {
    totalHours += entry.hours

    const uniqueTags = [...new Set(entry.tags)].sort((a, b) => a.localeCompare(b))
    const mappedAttachments = entry.attachments.map(toPresentationAttachment)

    const item: PresentationLogItem = {
      workDate: entry.workDate,
      hours: entry.hours,
      did: entry.did,
      learned: entry.learned,
      problem: entry.problem,
      isHighlight: entry.isHighlight,
      tags: uniqueTags,
      attachments: mappedAttachments
    }

    const { weekStart, weekEnd } = getBangkokWeekRange(entry.workDate)
    let bucket = weekMap.get(weekStart)
    if (!bucket) {
      bucket = { weekStart, weekEnd, entries: [] }
      weekMap.set(weekStart, bucket)
    }
    bucket.entries.push(item)

    for (const tag of uniqueTags) {
      const prev = skillMap.get(tag) ?? { hours: 0, count: 0 }
      skillMap.set(tag, { hours: prev.hours + entry.hours, count: prev.count + 1 })
    }

    if (entry.isHighlight) {
      highlights.push({
        workDate: entry.workDate,
        hours: entry.hours,
        did: entry.did,
        learned: entry.learned,
        problem: entry.problem,
        tags: uniqueTags,
        images: mappedAttachments.filter((a) => a.mime.startsWith('image/')),
        attachments: mappedAttachments
      })
    }

    const learnedText = entry.learned?.trim()
    if (learnedText) {
      learnings.push({ workDate: entry.workDate, text: learnedText })
    }

    const problemText = entry.problem?.trim()
    if (problemText) {
      problems.push({ workDate: entry.workDate, text: problemText })
    }
  }

  const weeks: PresentationWeek[] = [...weekMap.values()]
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map((w, index) => ({
      weekNumber: index + 1,
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      totalHours: roundHours(w.entries.reduce((sum, e) => sum + e.hours, 0)),
      entries: w.entries
    }))

  const skills: PresentationSkill[] = [...skillMap.entries()]
    .map(([tag, stat]) => ({
      tag,
      hours: roundHours(stat.hours),
      count: stat.count
    }))
    .sort((a, b) => b.hours - a.hours || a.tag.localeCompare(b.tag))

  return {
    totalHours: roundHours(totalHours),
    totalLogs: sorted.length,
    weeks,
    skills,
    highlights,
    learnings,
    problems
  }
}

/**
 * ดึงบันทึกทั้งหมดของนักศึกษาคนเดียว (รวมแท็กและไฟล์แนบแบบไม่ N+1) แล้วสร้างสรุปด้วย buildSummary()
 */
export async function getPresentationSummary(
  db: Db,
  studentId: string
): Promise<PresentationSummary> {
  const rows = await db
    .select()
    .from(logEntries)
    .where(eq(logEntries.studentId, studentId))
    .orderBy(asc(logEntries.workDate))

  if (rows.length === 0) return buildSummary([])

  const entryIds = rows.map((r) => r.id)

  const tagRows = await db
    .select({ logEntryId: logEntryTags.logEntryId, name: tags.name })
    .from(logEntryTags)
    .innerJoin(tags, eq(tags.id, logEntryTags.tagId))
    .where(inArray(logEntryTags.logEntryId, entryIds))
    .orderBy(asc(tags.name))

  const fileRows = await db
    .select({
      logEntryId: attachments.logEntryId,
      id: attachments.id,
      mime: attachments.mime,
      sizeBytes: attachments.sizeBytes
    })
    .from(attachments)
    .where(inArray(attachments.logEntryId, entryIds))
    .orderBy(asc(attachments.createdAt))

  const tagsByLog = new Map<string, string[]>()
  for (const t of tagRows) {
    const list = tagsByLog.get(t.logEntryId) ?? []
    list.push(t.name)
    tagsByLog.set(t.logEntryId, list)
  }

  const filesByLog = new Map<string, { id: string; mime: string; sizeBytes: number }[]>()
  for (const f of fileRows) {
    const list = filesByLog.get(f.logEntryId) ?? []
    list.push({ id: f.id, mime: f.mime, sizeBytes: f.sizeBytes })
    filesByLog.set(f.logEntryId, list)
  }

  const inputs: PresentationLogInput[] = rows.map((r) => ({
    workDate: r.workDate,
    hours: r.hours,
    did: r.did,
    learned: r.learned,
    problem: r.problem,
    isHighlight: r.isHighlight,
    tags: tagsByLog.get(r.id) ?? [],
    attachments: filesByLog.get(r.id) ?? []
  }))

  return buildSummary(inputs)
}

/**
 * ติดดาว/เอาดาวออกสำหรับบันทึกของนักศึกษา (อนุญาตแม้บันทึกจะถูกล็อกแล้ว เพราะไม่แก้เนื้อหา)
 * คืน null ถ้ายังไม่มีบันทึกของวันนั้น
 */
export async function setLogHighlight(
  db: Db,
  studentId: string,
  workDate: string,
  isHighlight: boolean
): Promise<HighlightResponse | null> {
  const [row] = await db
    .update(logEntries)
    .set({ isHighlight })
    .where(and(eq(logEntries.studentId, studentId), eq(logEntries.workDate, workDate)))
    .returning({ workDate: logEntries.workDate, isHighlight: logEntries.isHighlight })

  return row ?? null
}
