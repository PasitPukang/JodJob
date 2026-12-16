// คอมเมนต์ในบันทึก (ADV-2) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// คอมเมนต์ได้แม้บันทึกถูกล็อก (LOG-4 ล็อกแค่การแก้บันทึก)
import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { commentReads, comments, logEntries, students, users } from '../db/schema'
import type { Comment } from '../../shared/schemas/comment'

// ยังไม่ได้อ่าน = คอมเมนต์ของอีกฝ่ายที่เขียนหลัง last_seen_at ของผู้ดู (ไม่เคยเปิด = ทุกอัน)
// เทียบใน SQL เพราะ timestamp ของ Postgres ละเอียดถึง µs แต่ Date ของ JS แค่ ms
const unread = (viewerId: string) =>
  and(
    ne(comments.authorId, viewerId),
    or(isNull(commentReads.lastSeenAt), gt(comments.createdAt, commentReads.lastSeenAt))
  )

const readsOf = (viewerId: string) =>
  and(eq(commentReads.logEntryId, comments.logEntryId), eq(commentReads.userId, viewerId))

// log_entries.id ของบันทึกวันนั้น เฉพาะนักศึกษาที่ advisor_id = อาจารย์คนนี้ ไม่ใช่ = null (route ตอบ 404)
export async function getAdvisedLogId(
  db: Db,
  advisorId: string,
  studentId: string,
  workDate: string
): Promise<string | null> {
  const [row] = await db
    .select({ id: logEntries.id })
    .from(logEntries)
    .innerJoin(students, eq(students.id, logEntries.studentId))
    .where(
      and(
        eq(logEntries.studentId, studentId),
        eq(logEntries.workDate, workDate),
        eq(students.advisorId, advisorId)
      )
    )
  return row?.id ?? null
}

// คอมเมนต์ทั้งเธรด เก่าสุดก่อน แล้วถือว่าผู้ดูเปิดเธรดแล้ว (last_seen_at = คอมเมนต์ล่าสุดที่ส่งกลับไป)
// ใช้เวลาของคอมเมนต์แทน now() เพื่อไม่ให้คอมเมนต์ที่เข้ามาระหว่างนี้ถูกนับว่าอ่านแล้ว
export async function openThread(db: Db, logEntryId: string, viewerId: string): Promise<Comment[]> {
  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      authorId: comments.authorId,
      authorName: users.name,
      authorRole: users.role,
      createdAt: comments.createdAt,
      isNew: sql<boolean>`coalesce(${unread(viewerId)}, false)`
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .leftJoin(commentReads, readsOf(viewerId))
    .where(eq(comments.logEntryId, logEntryId))
    .orderBy(asc(comments.createdAt), asc(comments.id))

  if (rows.length > 0) {
    const lastSeen = sql`(select max(${comments.createdAt}) from ${comments} where ${inArray(
      comments.id,
      rows.map((r) => r.id)
    )})`
    await db
      .insert(commentReads)
      .values({ userId: viewerId, logEntryId, lastSeenAt: lastSeen })
      .onConflictDoUpdate({
        target: [commentReads.userId, commentReads.logEntryId],
        // greatest กันเปิด 2 แท็บพร้อมกันแล้ว request ที่ช้ากว่าเขียนเวลาเก่าทับ
        set: {
          lastSeenAt: sql`greatest(${commentReads.lastSeenAt}, excluded.last_seen_at)`,
          updatedAt: sql`now()`
        }
      })
  }

  return rows.map(({ authorId, createdAt, ...r }) => ({
    ...r,
    mine: authorId === viewerId,
    createdAt: createdAt.toISOString()
  }))
}

export async function addComment(
  db: Db,
  logEntryId: string,
  authorId: string,
  body: string
): Promise<Comment> {
  const [row] = await db.insert(comments).values({ logEntryId, authorId, body }).returning()
  const [author] = await db
    .select({ name: users.name, role: users.role })
    .from(users)
    .where(eq(users.id, authorId))
  return {
    id: row!.id,
    body: row!.body,
    authorName: author!.name,
    authorRole: author!.role,
    mine: true,
    isNew: false,
    createdAt: row!.createdAt.toISOString()
  }
}

// วันที่ (YYYY-MM-DD) ของบันทึกนักศึกษาคนนี้ที่มีคอมเมนต์ใหม่สำหรับผู้ดู
// route ต้องตรวจสิทธิ์ของผู้ดูต่อนักศึกษาคนนี้ก่อนเรียก
export async function unreadLogDates(
  db: Db,
  viewerId: string,
  studentId: string
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ date: logEntries.workDate })
    .from(comments)
    .innerJoin(logEntries, eq(logEntries.id, comments.logEntryId))
    .leftJoin(commentReads, readsOf(viewerId))
    .where(and(eq(logEntries.studentId, studentId), unread(viewerId)))
    .orderBy(asc(logEntries.workDate))
  return rows.map((r) => r.date)
}

// students.id ที่อาจารย์คนนี้ดูแลและมีคอมเมนต์ใหม่จากนักศึกษา (สำหรับหน้ารวม)
export async function unreadStudentIds(db: Db, advisorId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: students.id })
    .from(comments)
    .innerJoin(logEntries, eq(logEntries.id, comments.logEntryId))
    .innerJoin(students, eq(students.id, logEntries.studentId))
    .leftJoin(commentReads, readsOf(advisorId))
    .where(and(eq(students.advisorId, advisorId), unread(advisorId)))
  return rows.map((r) => r.id)
}

// อาจารย์คนนี้ดูแลนักศึกษาคนนี้ (students.advisor_id = อาจารย์) ใช้ก่อน unreadLogDates ฝั่งอาจารย์
export async function isAdvisedStudent(
  db: Db,
  advisorId: string,
  studentId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.advisorId, advisorId)))
  return !!row
}
