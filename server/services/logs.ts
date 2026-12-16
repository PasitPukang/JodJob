// บันทึกรายวัน (LOG-1, LOG-2) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
import { and, asc, eq, exists, ilike, inArray, isNull, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { attachments, logEntries, logEntryTags, students, tags } from '../db/schema'
import {
  isLocked,
  type Attachment,
  type LogEntry,
  type LogEntryBody
} from '../../shared/schemas/log'
import { getSettings } from './settings'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// students.id ของผู้ใช้ (null = ยังไม่มีข้อมูลนักศึกษา เช่นแอดมินยังไม่ได้ผูกรุ่น)
export async function getStudentIdForUser(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: students.id })
    .from(students)
    .where(eq(students.userId, userId))
  return row?.id ?? null
}

export async function getLogId(db: Db, studentId: string, workDate: string) {
  const [row] = await db
    .select({ id: logEntries.id, lockedAt: logEntries.lockedAt })
    .from(logEntries)
    .where(and(eq(logEntries.studentId, studentId), eq(logEntries.workDate, workDate)))
  return row ?? null
}

async function toLogEntry(
  db: Db | Tx,
  row: typeof logEntries.$inferSelect,
  lockDays: number
): Promise<LogEntry> {
  const tagRows = await db
    .select({ name: tags.name })
    .from(logEntryTags)
    .innerJoin(tags, eq(tags.id, logEntryTags.tagId))
    .where(eq(logEntryTags.logEntryId, row.id))
    .orderBy(asc(tags.name))
  const fileRows = await db
    .select()
    .from(attachments)
    .where(eq(attachments.logEntryId, row.id))
    .orderBy(asc(attachments.createdAt))
  return {
    workDate: row.workDate,
    hours: row.hours,
    did: row.did,
    learned: row.learned,
    problem: row.problem,
    tags: tagRows.map((t) => t.name),
    attachments: fileRows.map(toAttachment),
    locked: isLocked(row.workDate, row.lockedAt, lockDays),
    updatedAt: row.updatedAt.toISOString()
  }
}

export function toAttachment(row: typeof attachments.$inferSelect): Attachment {
  return {
    id: row.id,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString()
  }
}

export async function getLog(
  db: Db,
  studentId: string,
  workDate: string
): Promise<LogEntry | null> {
  const [row] = await db
    .select()
    .from(logEntries)
    .where(and(eq(logEntries.studentId, studentId), eq(logEntries.workDate, workDate)))
  return row ? toLogEntry(db, row, (await getSettings(db)).logLockDays) : null
}

// วันละ 1 บันทึก: ชน unique (student_id, work_date) แล้วแก้แถวเดิมแทน
// แท็กที่ส่งมาแทนที่ของเดิมทั้งชุด ชื่อที่ยังไม่มีสร้างใหม่ในตาราง tags (ใช้ร่วมกันทุกคน)
// แถวที่ locked_at ไม่ว่างไม่ถูกแก้ (where ใน onConflictDoUpdate กันแข่งกับคนตั้ง lock) คืน 'locked'
// วันเก่าเกิน logLockDays route ตรวจด้วย isLocked() ก่อนเรียก
export async function upsertLog(
  db: Db,
  studentId: string,
  workDate: string,
  input: LogEntryBody
): Promise<LogEntry | 'locked'> {
  const { logLockDays } = await getSettings(db)
  const values = {
    hours: input.hours,
    did: input.did,
    learned: input.learned,
    problem: input.problem
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(logEntries)
      .values({ studentId, workDate, ...values })
      .onConflictDoUpdate({
        target: [logEntries.studentId, logEntries.workDate],
        set: { ...values, updatedAt: sql`now()` },
        where: isNull(logEntries.lockedAt)
      })
      .returning()
    if (!row) return 'locked'
    await tx.delete(logEntryTags).where(eq(logEntryTags.logEntryId, row!.id))
    if (input.tags.length > 0) {
      await tx
        .insert(tags)
        .values(input.tags.map((name) => ({ name })))
        .onConflictDoNothing({ target: tags.name })
      const tagRows = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(inArray(tags.name, input.tags))
      await tx
        .insert(logEntryTags)
        .values(tagRows.map((t) => ({ logEntryId: row!.id, tagId: t.id })))
    }
    return toLogEntry(tx, row!, logLockDays)
  })
}

// แนะนำแท็กที่ขึ้นต้นด้วยคำที่พิมพ์ (ไม่สนตัวพิมพ์เล็กใหญ่) ไม่พิมพ์ = เรียงตามชื่อ
export async function searchTags(db: Db, q: string, limit = 10): Promise<string[]> {
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`)
  const rows = await db
    .select({ name: tags.name })
    .from(tags)
    .where(
      and(
        // เฉพาะแท็กที่ยังมีบันทึกใช้อยู่ แท็กที่ไม่มีใครใช้แล้วไม่โผล่ให้คนอื่นเห็น
        exists(db.select().from(logEntryTags).where(eq(logEntryTags.tagId, tags.id))),
        q ? ilike(tags.name, `${escaped}%`) : undefined
      )
    )
    .orderBy(asc(tags.name))
    .limit(limit)
  return rows.map((r) => r.name)
}
