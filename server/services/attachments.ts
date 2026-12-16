// ไฟล์แนบของบันทึก (LOG-2) ตรวจชนิดจาก magic bytes ไม่เชื่อนามสกุลหรือ Content-Type ที่ผู้ใช้ส่งมา
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { count, eq, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { attachments, logEntries } from '../db/schema'
import {
  MAX_ATTACHMENT_BYTES_PER_STUDENT,
  MAX_ATTACHMENTS_PER_LOG,
  type Attachment
} from '../../shared/schemas/log'
import { toAttachment } from './logs'

const startsWith = (buf: Uint8Array, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b)

// คืน mime กับนามสกุล หรือ null ถ้าไม่ใช่ PNG/JPEG/WebP/PDF หรือชนิดนั้นไม่อยู่ใน allowed (ค่าตั้ง attachmentTypes)
export function detectFileType(
  buf: Uint8Array,
  allowed: readonly string[]
): { mime: string; ext: string } | null {
  const type = sniff(buf)
  return type && allowed.includes(type.mime) ? type : null
}

function sniff(buf: Uint8Array): { mime: string; ext: string } | null {
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', ext: 'png' }
  }
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' }
  // RIFF....WEBP
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { mime: 'image/webp', ext: 'webp' }
  }
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d]))
    return { mime: 'application/pdf', ext: 'pdf' }
  return null
}

// โฟลเดอร์เก็บไฟล์ ตั้งด้วย NUXT_UPLOAD_DIR (ค่าเริ่มต้น ./uploads ซึ่งอยู่ใน .gitignore)
export function uploadRoot(dir: string): string {
  return resolve(dir || 'uploads')
}

export type SaveResult =
  { kind: 'ok'; attachment: Attachment } | { kind: 'too_many' } | { kind: 'quota' }

// ชื่อไฟล์บนดิสก์เป็น uuid เสมอ ไม่ใช้ชื่อที่ผู้ใช้ส่งมา (กัน path traversal)
export async function saveAttachment(
  db: Db,
  root: string,
  logEntryId: string,
  data: Uint8Array,
  type: { mime: string; ext: string }
): Promise<SaveResult> {
  const filePath = `${randomUUID()}.${type.ext}`
  await mkdir(root, { recursive: true })
  await writeFile(join(root, filePath), data)
  try {
    return await db.transaction(async (tx) => {
      // ล็อกแถวนักศึกษาไว้ กันอัปโหลดพร้อมกันหลายไฟล์จนเกินจำนวนหรือโควตา
      const [log] = await tx
        .select({ studentId: logEntries.studentId })
        .from(logEntries)
        .where(eq(logEntries.id, logEntryId))
      await tx.execute(sql`SELECT 1 FROM students WHERE id = ${log!.studentId} FOR UPDATE`)
      const [{ n }] = (await tx
        .select({ n: count() })
        .from(attachments)
        .where(eq(attachments.logEntryId, logEntryId))) as [{ n: number }]
      const [{ used }] = (await tx
        .select({ used: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)::int` })
        .from(attachments)
        .innerJoin(logEntries, eq(logEntries.id, attachments.logEntryId))
        .where(eq(logEntries.studentId, log!.studentId))) as [{ used: number }]
      const over =
        n >= MAX_ATTACHMENTS_PER_LOG
          ? ('too_many' as const)
          : used + data.length > MAX_ATTACHMENT_BYTES_PER_STUDENT
            ? ('quota' as const)
            : null
      if (over) {
        await rm(join(root, filePath), { force: true })
        return { kind: over }
      }
      const [row] = await tx
        .insert(attachments)
        .values({ logEntryId, filePath, mime: type.mime, sizeBytes: data.length })
        .returning()
      return { kind: 'ok', attachment: toAttachment(row!) } as const
    })
  } catch (e) {
    await rm(join(root, filePath), { force: true })
    throw e
  }
}

// แถวไฟล์แนบพร้อม students.id ของเจ้าของบันทึก ไว้ให้ route เช็กสิทธิ์ก่อนส่งไฟล์
export async function findAttachment(db: Db, id: string) {
  const [row] = await db
    .select({
      filePath: attachments.filePath,
      mime: attachments.mime,
      studentId: logEntries.studentId
    })
    .from(attachments)
    .innerJoin(logEntries, eq(logEntries.id, attachments.logEntryId))
    .where(eq(attachments.id, id))
  return row ?? null
}

export function readAttachment(root: string, filePath: string): Promise<Buffer> {
  return readFile(join(root, filePath))
}
