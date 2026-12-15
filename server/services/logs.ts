// บันทึกรายวัน (LOG-1) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
import { and, eq, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { logEntries, students } from '../db/schema'
import type { LogEntry, LogEntryBody } from '../../shared/schemas/log'

// students.id ของผู้ใช้ (null = ยังไม่มีข้อมูลนักศึกษา เช่นแอดมินยังไม่ได้ผูกรุ่น)
export async function getStudentIdForUser(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: students.id })
    .from(students)
    .where(eq(students.userId, userId))
  return row?.id ?? null
}

function toLogEntry(row: typeof logEntries.$inferSelect): LogEntry {
  return {
    workDate: row.workDate,
    hours: row.hours,
    did: row.did,
    learned: row.learned,
    problem: row.problem,
    updatedAt: row.updatedAt.toISOString()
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
  return row ? toLogEntry(row) : null
}

// วันละ 1 บันทึก: ชน unique (student_id, work_date) แล้วแก้แถวเดิมแทน
// LOG-4: ต้องกันแถวที่ locked_at ไม่ว่างที่นี่ด้วย (where ใน onConflictDoUpdate) ไม่งั้น PUT ตรงๆ แก้บันทึกที่ล็อกได้
export async function upsertLog(
  db: Db,
  studentId: string,
  workDate: string,
  input: LogEntryBody
): Promise<LogEntry> {
  const values = {
    hours: input.hours,
    did: input.did,
    learned: input.learned,
    problem: input.problem
  }
  const [row] = await db
    .insert(logEntries)
    .values({ studentId, workDate, ...values })
    .onConflictDoUpdate({
      target: [logEntries.studentId, logEntries.workDate],
      set: { ...values, updatedAt: sql`now()` }
    })
    .returning()
  return toLogEntry(row!)
}
