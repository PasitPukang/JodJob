import { describe, expect, it } from 'vitest'
import { parseHolidayCsv } from '../../server/services/holidays'
import {
  HOLIDAY_IMPORT_MAX_ROWS,
  holidayImportSchema,
  holidayInputSchema,
  holidayListQuerySchema
} from '../../shared/schemas/holiday'

const header = 'date,name'

describe('SYS-3 parseHolidayCsv', () => {
  it('รับไฟล์ที่ถูกต้อง ตัดช่องว่าง รับ BOM บรรทัดว่าง และชื่อที่มีจุลภาคในเครื่องหมายคำพูด', () => {
    const r = parseHolidayCsv(
      `\uFEFF${header}\r\n 2027-01-01 , วันขึ้นปีใหม่ \r\n\r\n2027-04-13,"สงกรานต์, วันแรก"\r\n`
    )
    expect(r).toEqual({
      kind: 'ok',
      rows: [
        { date: '2027-01-01', name: 'วันขึ้นปีใหม่' },
        { date: '2027-04-13', name: 'สงกรานต์, วันแรก' }
      ]
    })
  })

  it('วันที่ไม่มีจริง รูปแบบผิด ปี พ.ศ. และชื่อว่าง ปฏิเสธทั้งไฟล์พร้อมเลขแถวตามไฟล์', () => {
    const r = parseHolidayCsv(
      [
        header,
        '2027-01-01,ปีใหม่',
        '2027-02-29,ไม่มีจริง',
        '',
        '01/05/2027,รูปแบบผิด',
        '2570-01-01,ปี พ.ศ.',
        '2027-05-04,',
        '2027-05-05'
      ].join('\n')
    )
    expect(r.kind).toBe('invalid')
    if (r.kind !== 'invalid') return
    expect(r.errors.map((e) => e.row)).toEqual([3, 5, 6, 7, 8])
    expect(r.errors[0]!.message).toContain('date:')
    expect(r.errors[2]!.message).toContain('ค.ศ.')
    expect(r.errors[3]!.message).toContain('name:')
    expect(r.errors[4]!.message).toContain('2 คอลัมน์')
  })

  it('วันที่ซ้ำกันในไฟล์ถือว่าผิด บอกแถวแรกที่ซ้ำ', () => {
    const r = parseHolidayCsv([header, '2027-01-01,ก', '2027-01-02,ข', '2027-01-01,ค'].join('\n'))
    expect(r).toEqual({
      kind: 'invalid',
      errors: [{ row: 4, message: 'date: ซ้ำกับแถว 2 ในไฟล์' }]
    })
  })

  it(`เกิน ${HOLIDAY_IMPORT_MAX_ROWS} แถวไม่รับ แต่ ${HOLIDAY_IMPORT_MAX_ROWS} แถวพอดีรับได้`, () => {
    const day = (i: number) => {
      const d = new Date(Date.UTC(2027, 0, 1 + i))
      return `${d.toISOString().slice(0, 10)},วันที่ ${i}`
    }
    const lines = (n: number) => [header, ...Array.from({ length: n }, (_, i) => day(i))].join('\n')
    const ok = parseHolidayCsv(lines(HOLIDAY_IMPORT_MAX_ROWS))
    expect(ok.kind === 'ok' && ok.rows.length).toBe(HOLIDAY_IMPORT_MAX_ROWS)
    const tooMany = parseHolidayCsv(lines(HOLIDAY_IMPORT_MAX_ROWS + 1))
    expect(tooMany.kind).toBe('invalid')
    expect(tooMany.kind === 'invalid' && tooMany.errors[0]!.message).toContain('ไม่เกิน')
  })

  it('หัวตารางผิด ไฟล์ว่าง และเครื่องหมายคำพูดไม่ปิด ไม่รับ', () => {
    expect(parseHolidayCsv('day,name\n2027-01-01,ก').kind).toBe('invalid')
    expect(parseHolidayCsv('name,date\n2027-01-01,ก').kind).toBe('invalid')
    expect(parseHolidayCsv(`${header}\n\n`)).toEqual({
      kind: 'invalid',
      errors: [{ row: 2, message: 'ไม่พบข้อมูลในไฟล์' }]
    })
    expect(parseHolidayCsv(`${header}\n2027-01-01,"ไม่ปิด`).kind).toBe('invalid')
  })
})

describe('SYS-3 holiday schemas', () => {
  it('รับวันที่จริงและชื่อ ปฏิเสธคีย์เกินและวันที่ผิด', () => {
    expect(holidayInputSchema.parse({ date: '2028-02-29', name: ' ก ' })).toEqual({
      date: '2028-02-29',
      name: 'ก'
    })
    expect(holidayInputSchema.safeParse({ date: '2027-02-29', name: 'ก' }).success).toBe(false)
    expect(holidayInputSchema.safeParse({ date: '2027-01-01', name: 'ก', x: 1 }).success).toBe(
      false
    )
    expect(
      holidayInputSchema.safeParse({ date: '2027-01-01', name: 'ก'.repeat(201) }).success
    ).toBe(false)
  })

  it('ปฏิเสธชื่อที่มี NUL หรืออักขระแทนที่ (ไฟล์ที่ไม่ใช่ UTF-8)', () => {
    expect(holidayInputSchema.safeParse({ date: '2027-01-01', name: 'ก\u0000ข' }).success).toBe(
      false
    )
    expect(holidayInputSchema.safeParse({ date: '2027-01-01', name: 'ว\uFFFDน' }).success).toBe(
      false
    )
  })

  it('query year เป็นเลข ค.ศ. หรือไม่ส่งก็ได้ ปฏิเสธคีย์อื่น', () => {
    expect(holidayListQuerySchema.parse({ year: '2027' })).toEqual({ year: 2027 })
    expect(holidayListQuerySchema.parse({})).toEqual({})
    expect(holidayListQuerySchema.safeParse({ year: '2570' }).success).toBe(false)
    expect(holidayListQuerySchema.safeParse({ year: 'abc' }).success).toBe(false)
    expect(holidayListQuerySchema.safeParse({ year: '2027', x: '1' }).success).toBe(false)
  })

  it('body ของ import ต้องมี csv ไม่ว่าง', () => {
    expect(holidayImportSchema.safeParse({ csv: '' }).success).toBe(false)
    expect(holidayImportSchema.safeParse({}).success).toBe(false)
    expect(holidayImportSchema.safeParse({ csv: 'date,name' }).success).toBe(true)
  })
})
