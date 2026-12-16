// วันหยุดที่ไม่นับเป็นวันขาด (SYS-3) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// ทุกการเปลี่ยนแปลงลง audit ใน transaction เดียวกัน
import { and, asc, eq, gte, lte } from 'drizzle-orm'
import Papa from 'papaparse'
import {
  HOLIDAY_CSV_COLUMNS,
  HOLIDAY_IMPORT_MAX_ROWS,
  holidayInputSchema,
  type HolidayCsvError,
  type HolidayImportResult,
  type HolidayInput,
  type HolidayItem
} from '../../shared/schemas/holiday'
import type { Db } from '../db'
import { holidays } from '../db/schema'
import { recordAudit } from './audit'

// ---------- ฟังก์ชันล้วน (unit test) ----------

export type HolidayCsvResult =
  { kind: 'ok'; rows: HolidayInput[] } | { kind: 'invalid'; errors: HolidayCsvError[] }

// แปลง CSV (หัวตาราง date,name) เป็นแถวที่ผ่าน Zod ทุกแถว มีแถวผิดแม้แถวเดียว = ไม่รับทั้งไฟล์
// เลขแถวตามไฟล์ (แถว 1 = หัวตาราง) วันที่ซ้ำกันในไฟล์ถือว่าผิด เพราะไม่รู้ว่าจะใช้ชื่อไหน
export function parseHolidayCsv(text: string): HolidayCsvResult {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
    delimiter: ',',
    skipEmptyLines: false
  })
  if (parsed.errors.length) {
    return {
      kind: 'invalid',
      errors: parsed.errors.map((e) => ({ row: (e.row ?? 0) + 1, message: 'รูปแบบ CSV ไม่ถูกต้อง' }))
    }
  }
  const header = (parsed.data[0] ?? []).map((h) => h.trim().toLowerCase())
  if (header.join(',') !== HOLIDAY_CSV_COLUMNS.join(',')) {
    return {
      kind: 'invalid',
      errors: [{ row: 1, message: `หัวตารางต้องเป็น ${HOLIDAY_CSV_COLUMNS.join(',')}` }]
    }
  }
  const filled = parsed.data
    .slice(1)
    .map((cells, i) => ({ row: i + 2, cells }))
    .filter((r) => !(r.cells.length === 1 && r.cells[0]!.trim() === ''))
  if (!filled.length) return { kind: 'invalid', errors: [{ row: 2, message: 'ไม่พบข้อมูลในไฟล์' }] }
  if (filled.length > HOLIDAY_IMPORT_MAX_ROWS) {
    return {
      kind: 'invalid',
      errors: [{ row: 1, message: `นำเข้าได้ครั้งละไม่เกิน ${HOLIDAY_IMPORT_MAX_ROWS} แถว` }]
    }
  }

  const rows: HolidayInput[] = []
  const errors: HolidayCsvError[] = []
  const seen = new Map<string, number>()
  for (const { row, cells } of filled) {
    if (cells.length !== 2) {
      errors.push({ row, message: `มี ${cells.length} คอลัมน์ ต้องมี 2 คอลัมน์` })
      continue
    }
    const result = holidayInputSchema.safeParse({ date: cells[0]!.trim(), name: cells[1] })
    if (!result.success) {
      errors.push({
        row,
        message: result.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join(', ')
      })
      continue
    }
    const first = seen.get(result.data.date)
    if (first) {
      errors.push({ row, message: `date: ซ้ำกับแถว ${first} ในไฟล์` })
      continue
    }
    seen.set(result.data.date, row)
    rows.push(result.data)
  }
  return errors.length ? { kind: 'invalid', errors } : { kind: 'ok', rows }
}

// ---------- ฟังก์ชันที่ใช้ฐานข้อมูล ----------

// ไม่ส่ง year = ทุกปี เรียงตามวันที่
export async function listHolidays(db: Db, year?: number): Promise<HolidayItem[]> {
  return db
    .select({ date: holidays.date, name: holidays.name })
    .from(holidays)
    .where(
      year === undefined
        ? undefined
        : and(gte(holidays.date, `${year}-01-01`), lte(holidays.date, `${year}-12-31`))
    )
    .orderBy(asc(holidays.date))
}

// วันหยุดในช่วง start ถึง end (รวมสองวัน) สำหรับส่งให้ workdaysBetween query เดียว
export async function listHolidayDates(db: Db, start: string, end: string): Promise<Set<string>> {
  if (start > end) return new Set()
  const rows = await db
    .select({ date: holidays.date })
    .from(holidays)
    .where(and(gte(holidays.date, start), lte(holidays.date, end)))
  return new Set(rows.map((r) => r.date))
}

export type CreateHolidayResult = { kind: 'ok'; holiday: HolidayItem } | { kind: 'duplicate' }

// วันที่เป็น primary key: ON CONFLICT DO NOTHING ทำให้ request ซ้ำพร้อมกันได้ duplicate ไม่ใช่ 500
export async function createHoliday(
  db: Db,
  input: HolidayInput,
  actorId: string,
  ip: string | null
): Promise<CreateHolidayResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(holidays)
      .values({ ...input, createdBy: actorId })
      .onConflictDoNothing()
      .returning({ date: holidays.date, name: holidays.name })
    if (!row) return { kind: 'duplicate' } as const
    await recordAudit(
      tx,
      'holiday_created',
      { actorId, targetType: 'holiday', targetId: row.date, detail: { ...row } },
      ip
    )
    return { kind: 'ok', holiday: row } as const
  })
}

// คืน false เมื่อไม่มีวันนั้น (route ตอบ 404)
export async function deleteHoliday(
  db: Db,
  date: string,
  actorId: string,
  ip: string | null
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(holidays)
      .where(eq(holidays.date, date))
      .returning({ date: holidays.date, name: holidays.name })
    if (!row) return false
    await recordAudit(
      tx,
      'holiday_deleted',
      { actorId, targetType: 'holiday', targetId: row.date, detail: { ...row } },
      ip
    )
    return true
  })
}

// กติกาซ้ำ: วันที่มีในระบบแล้วข้าม (คงชื่อเดิม) และนับเป็น skipped เพิ่มเฉพาะวันใหม่
// rows ต้องผ่าน parseHolidayCsv มาแล้ว (ไม่มีวันซ้ำในไฟล์) ไม่มีวันใหม่เลย = ไม่เขียนและไม่ลง audit
export async function importHolidays(
  db: Db,
  rows: HolidayInput[],
  actorId: string,
  ip: string | null
): Promise<HolidayImportResult> {
  if (!rows.length) return { inserted: 0, skipped: 0 }
  return db.transaction(async (tx) => {
    const added = await tx
      .insert(holidays)
      .values(rows.map((r) => ({ ...r, createdBy: actorId })))
      .onConflictDoNothing()
      .returning({ date: holidays.date })
    const result = { inserted: added.length, skipped: rows.length - added.length }
    if (added.length) {
      await recordAudit(
        tx,
        'holidays_imported',
        {
          actorId,
          targetType: 'holiday',
          detail: { ...result, dates: added.map((a) => a.date).sort() }
        },
        ip
      )
    }
    return result
  })
}
