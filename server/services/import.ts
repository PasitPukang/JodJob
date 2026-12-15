// นำเข้ารายชื่อนักศึกษาจาก CSV (ADM-1) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// ลำดับ: parseImport (ล้วน) → checkAgainstDb → commitImport (transaction เดียว)
// รหัสผ่านเริ่มต้นสุ่มรายคน คืนให้ผู้เรียกครั้งเดียว ห้ามใส่ log หรือ audit
import { randomInt } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { inArray } from 'drizzle-orm'
import { createError, getRequestHeader, readMultipartFormData, type H3Event } from 'h3'
import Papa from 'papaparse'
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  importRowSchema,
  type ImportRow,
  type ImportRowError
} from '../../shared/schemas/import'
import type { Db } from '../db'
import { cohorts, students, users } from '../db/schema'
import { recordAudit } from './audit'

export type ValidImportRow = ImportRow & { cohortId: string }

export type ParseResult =
  | { kind: 'fatal'; message: string }
  | { kind: 'parsed'; rows: Array<{ row: number; data: ImportRow }>; errors: ImportRowError[] }

const FIELD_OF_COLUMN = {
  email: 'email',
  name: 'name',
  student_code: 'studentCode',
  cohort: 'cohort'
} as const
const COLUMN_OF_FIELD: Record<string, string> = {
  email: 'email',
  name: 'name',
  studentCode: 'student_code',
  cohort: 'cohort'
}

// ---------- ฟังก์ชันล้วน (unit test) ----------

// ข้อความตามชนิด error ของ papaparse (ชนิดอื่นใช้ข้อความกลาง)
const PARSE_ERROR_MESSAGE: Record<string, string> = {
  MissingQuotes: 'เปิดเครื่องหมายคำพูด (") แล้วไม่มีเครื่องหมายปิด',
  InvalidQuotes: 'เครื่องหมายคำพูด (") อยู่ผิดตำแหน่งในช่อง'
}

// แปลงข้อความ CSV เป็นแถวที่ผ่าน Zod แล้ว + รายการแถวผิด (เลขแถวตามไฟล์ แถว 1 = หัวตาราง)
export function parseImport(text: string): ParseResult {
  // delimiter ระบุตายตัว ไม่ให้ papaparse เดา และไม่ข้ามบรรทัดว่างเพื่อให้เลขแถวตรงกับไฟล์
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
    delimiter: ',',
    skipEmptyLines: false
  })
  const records = parsed.data
  const isBlank = (cells: string[]) => cells.length === 1 && cells[0]!.trim() === ''

  const header = (records[0] ?? []).map((h) => h.trim().toLowerCase())
  const columnsOk =
    header.length === IMPORT_COLUMNS.length && IMPORT_COLUMNS.every((c) => header.includes(c))
  if (!columnsOk) {
    return { kind: 'fatal', message: `หัวตารางต้องเป็น ${IMPORT_COLUMNS.join(',')} เท่านั้น` }
  }

  const dataRows = records.slice(1).map((cells, i) => ({ row: i + 2, cells }))
  const filled = dataRows.filter((r) => !isBlank(r.cells))
  if (filled.length === 0) return { kind: 'fatal', message: 'ไม่พบข้อมูลนักศึกษาในไฟล์' }
  if (filled.length > IMPORT_MAX_ROWS) {
    return { kind: 'fatal', message: `นำเข้าได้ครั้งละไม่เกิน ${IMPORT_MAX_ROWS} แถว` }
  }

  const errors: ImportRowError[] = []
  // เครื่องหมายคำพูดผิดทำให้แถวที่เหลือแตกผิด จึงรายงานแล้วหยุดตรวจต่อ
  for (const e of parsed.errors) {
    errors.push({
      row: (e.row ?? 0) + 1,
      message: PARSE_ERROR_MESSAGE[e.code] ?? 'รูปแบบ CSV ไม่ถูกต้อง'
    })
  }
  if (errors.length > 0) return { kind: 'parsed', rows: [], errors }

  const rows: Array<{ row: number; data: ImportRow }> = []
  for (const { row, cells } of filled) {
    if (cells.length !== header.length) {
      errors.push({ row, message: `มี ${cells.length} คอลัมน์ ต้องมี ${header.length} คอลัมน์` })
      continue
    }
    const raw: Record<string, string> = {}
    header.forEach((col, i) => {
      raw[FIELD_OF_COLUMN[col as keyof typeof FIELD_OF_COLUMN]] = cells[i]!
    })
    const result = importRowSchema.safeParse(raw)
    if (result.success) {
      rows.push({ row, data: result.data })
    } else {
      const reasons = result.error.issues.map(
        (issue) => `${COLUMN_OF_FIELD[String(issue.path[0])] ?? 'แถว'}: ${issue.message}`
      )
      errors.push({ row, message: reasons.join(', ') })
    }
  }
  return { kind: 'parsed', rows, errors }
}

// ตัวอักษรที่ไม่สับสนกัน (ไม่มี 0/O 1/l/I) ยาว 12 ตัว ใช้ randomInt ของ crypto
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
export function generatePassword(length = 12): string {
  return Array.from({ length }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]!).join(
    ''
  )
}

// ---------- ฟังก์ชันที่ใช้ฐานข้อมูล ----------

export type ImportCheck =
  | { kind: 'fatal'; message: string }
  | { kind: 'invalid'; errors: ImportRowError[] }
  | { kind: 'ok'; rows: ValidImportRow[] }

// ตรวจไฟล์ทั้งหมดรวมกับข้อมูลในระบบ (อีเมล/รหัสนักศึกษาซ้ำ ไม่พบรุ่น) ไม่เขียนอะไรลงฐานข้อมูล
export async function checkAgainstDb(db: Db, text: string): Promise<ImportCheck> {
  const parsed = parseImport(text)
  if (parsed.kind === 'fatal') return parsed

  const problems = new Map<number, string[]>()
  const addProblem = (row: number, message: string) =>
    problems.set(row, [...(problems.get(row) ?? []), message])
  for (const e of parsed.errors) addProblem(e.row, e.message)

  const { rows } = parsed
  const seenEmail = new Map<string, number>()
  const seenCode = new Map<string, number>()
  for (const { row, data } of rows) {
    const emailRow = seenEmail.get(data.email)
    if (emailRow) addProblem(row, `email: ซ้ำกับแถว ${emailRow} ในไฟล์`)
    else seenEmail.set(data.email, row)
    const codeRow = seenCode.get(data.studentCode)
    if (codeRow) addProblem(row, `student_code: ซ้ำกับแถว ${codeRow} ในไฟล์`)
    else seenCode.set(data.studentCode, row)
  }

  const [emailHits, codeHits, cohortHits] = rows.length
    ? await Promise.all([
        db
          .select({ email: users.email })
          .from(users)
          .where(inArray(users.email, [...seenEmail.keys()])),
        db
          .select({ code: students.studentCode })
          .from(students)
          .where(inArray(students.studentCode, [...seenCode.keys()])),
        db
          .select({ id: cohorts.id, name: cohorts.name })
          .from(cohorts)
          .where(inArray(cohorts.name, [...new Set(rows.map((r) => r.data.cohort))]))
      ])
    : [[], [], []]
  const takenEmails = new Set(emailHits.map((r) => r.email))
  const takenCodes = new Set(codeHits.map((r) => r.code))
  const cohortIds = new Map(cohortHits.map((c) => [c.name, c.id]))

  for (const { row, data } of rows) {
    if (takenEmails.has(data.email)) addProblem(row, 'email: มีบัญชีนี้อยู่ในระบบแล้ว')
    if (takenCodes.has(data.studentCode)) addProblem(row, 'student_code: มีรหัสนี้อยู่ในระบบแล้ว')
    if (!cohortIds.has(data.cohort)) addProblem(row, `cohort: ไม่พบรุ่น "${data.cohort}"`)
  }

  if (problems.size > 0) {
    const errors = [...problems]
      .map(([row, messages]) => ({ row, message: messages.join(', ') }))
      .sort((a, b) => a.row - b.row)
    return { kind: 'invalid', errors }
  }
  return {
    kind: 'ok',
    rows: rows.map(({ data }) => ({ ...data, cohortId: cohortIds.get(data.cohort)! }))
  }
}

export type CommitResult =
  | { kind: 'ok'; created: Array<ImportRow & { password: string }> }
  // อีเมล/รหัสนักศึกษาถูกสร้างตัดหน้าระหว่างตรวจกับบันทึก (unique ชน) ไม่บันทึกอะไรเลย
  | { kind: 'conflict' }

const HASH_BATCH = 4

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}

// สร้างบัญชีนักศึกษาทั้งหมดใน transaction เดียว (ผิดที่ใดที่หนึ่ง = ย้อนทั้งหมด รวม audit)
// รับเฉพาะแถวที่ผ่าน checkAgainstDb แล้ว hash รหัสก่อนเปิด transaction เพื่อไม่ถือ lock นาน
export async function commitImport(
  db: Db,
  rows: ValidImportRow[],
  actorId: string,
  ip: string | null
): Promise<CommitResult> {
  const passwords = rows.map(() => generatePassword())
  // argon2 กิน memory ต่อครั้งมาก จึง hash ทีละไม่เกิน 4 ตัวไม่ใช่ทั้งไฟล์พร้อมกัน
  const hashes: string[] = []
  for (let i = 0; i < passwords.length; i += HASH_BATCH) {
    hashes.push(...(await Promise.all(passwords.slice(i, i + HASH_BATCH).map((p) => hash(p)))))
  }

  try {
    await db.transaction(async (tx) => {
      const created = await tx
        .insert(users)
        .values(
          rows.map((r, i) => ({
            email: r.email,
            name: r.name,
            role: 'student' as const,
            passwordHash: hashes[i]!,
            mustChangePassword: true
          }))
        )
        .returning({ id: users.id, email: users.email })
      const idByEmail = new Map(created.map((u) => [u.email, u.id]))
      await tx.insert(students).values(
        rows.map((r) => ({
          userId: idByEmail.get(r.email)!,
          studentCode: r.studentCode,
          cohortId: r.cohortId
        }))
      )
      await recordAudit(
        tx,
        'students_imported',
        {
          actorId,
          targetType: 'import',
          detail: { count: rows.length, userIds: created.map((u) => u.id) }
        },
        ip
      )
    })
  } catch (e) {
    if (isUniqueViolation(e)) return { kind: 'conflict' }
    // error ดิบของ driver มี params (รวม password hash) ห้ามโยนต่อไปลง log จึง log แค่รหัส error
    const err = e as { code?: string; cause?: { code?: string } }
    console.error('import commit failed', err?.cause?.code ?? err?.code ?? 'unknown')
    throw createError({ statusCode: 500, message: 'นำเข้าไม่สำเร็จ' })
  }
  return {
    kind: 'ok',
    created: rows.map(({ cohortId: _cohortId, ...r }, i) => ({ ...r, password: passwords[i]! }))
  }
}

// ---------- รับไฟล์จาก request ----------

// อ่านไฟล์ CSV (multipart field "file") เป็นข้อความ UTF-8 โดยตัดขนาดก่อนอ่าน body เข้า memory
export async function readCsvUpload(event: H3Event): Promise<string> {
  const length = Number(getRequestHeader(event, 'content-length'))
  if (!length || length > IMPORT_MAX_BYTES + 64 * 1024) {
    throw createError({ statusCode: 413, message: 'ไฟล์ต้องไม่เกิน 100 KB' })
  }
  const parts = await readMultipartFormData(event).catch(() => undefined)
  const file = parts?.find((p) => p.name === 'file' && p.filename !== undefined)
  if (!file || file.data.length === 0) {
    throw createError({ statusCode: 400, message: 'กรุณาเลือกไฟล์ CSV' })
  }
  if (file.data.length > IMPORT_MAX_BYTES) {
    throw createError({ statusCode: 413, message: 'ไฟล์ต้องไม่เกิน 100 KB' })
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file.data)
  } catch {
    throw createError({
      statusCode: 400,
      message: 'ไฟล์ต้องเป็น CSV แบบ UTF-8 (ใน Excel เลือก "CSV UTF-8")'
    })
  }
}
