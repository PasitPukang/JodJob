// integration test ของ SYS-3 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL และ migrate ถึง 0006)
// ตาราง holidays ใช้ร่วมทั้งระบบ จึงใช้ปี 2099 ที่ไม่มีข้อมูลจริงหรือ test อื่นใช้ และลบแถวที่สร้างใน afterAll
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, holidays, users } from '../../server/db/schema'
import {
  createHoliday,
  deleteHoliday,
  importHolidays,
  listHolidayDates,
  listHolidays,
  parseHolidayCsv
} from '../../server/services/holidays'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('SYS-3 วันหยุดกับฐานข้อมูลจริง', () => {
  const tag = randomUUID().slice(0, 8)
  const YEAR = 2099
  const dates = ['2099-01-01', '2099-04-13', '2099-04-14', '2099-12-31']
  let conn: ReturnType<typeof createDb>
  let actorId: string

  const auditsOf = (action: string) =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, actorId), eq(auditLogs.action, action)))

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    await conn.db.delete(holidays).where(inArray(holidays.date, dates))
    const [actor] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-sa@jodjob.test`,
        name: 'sa',
        role: 'superadmin',
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    actorId = actor!.id
  })

  afterAll(async () => {
    if (conn) {
      await conn.db.delete(holidays).where(inArray(holidays.date, dates))
      await conn.db.update(users).set({ isActive: false }).where(eq(users.id, actorId))
      await conn.client.end()
    }
  })

  it('เพิ่มวันหยุดแล้วลง audit วันซ้ำได้ duplicate และไม่ลง audit ซ้ำ', async () => {
    const input = { date: '2099-01-01', name: `ปีใหม่ ${tag}` }
    expect(await createHoliday(conn.db, input, actorId, '127.0.0.1')).toEqual({
      kind: 'ok',
      holiday: input
    })
    expect(await createHoliday(conn.db, { ...input, name: 'ชื่ออื่น' }, actorId, null)).toEqual({
      kind: 'duplicate'
    })
    const rows = await auditsOf('holiday_created')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      targetType: 'holiday',
      targetId: '2099-01-01',
      ip: '127.0.0.1',
      detail: input
    })
    expect(await listHolidays(conn.db, YEAR)).toEqual([input])
  })

  it('เพิ่มวันเดียวกันพร้อมกันได้ ok หนึ่งครั้งและ duplicate หนึ่งครั้ง ไม่ 500', async () => {
    const input = { date: '2099-12-31', name: `สิ้นปี ${tag}` }
    const results = await Promise.all([
      createHoliday(conn.db, input, actorId, null),
      createHoliday(conn.db, input, actorId, null)
    ])
    expect(results.map((r) => r.kind).sort()).toEqual(['duplicate', 'ok'])
  })

  it('นำเข้า CSV: วันที่มีอยู่แล้วข้าม ชื่อเดิมไม่ถูกเขียนทับ ลง audit หนึ่งแถวพร้อมจำนวน', async () => {
    const csv = parseHolidayCsv(
      `date,name\n2099-01-01,ทับไม่ได้\n2099-04-13,สงกรานต์ ${tag}\n2099-04-14,สงกรานต์ ${tag}\n`
    )
    expect(csv.kind).toBe('ok')
    if (csv.kind !== 'ok') return
    expect(await importHolidays(conn.db, csv.rows, actorId, null)).toEqual({
      inserted: 2,
      skipped: 1
    })
    const list = await listHolidays(conn.db, YEAR)
    expect(list.map((h) => h.date)).toEqual(dates)
    expect(list[0]!.name).toBe(`ปีใหม่ ${tag}`)
    const audits = await auditsOf('holidays_imported')
    expect(audits).toHaveLength(1)
    expect(audits[0]!.detail).toEqual({
      inserted: 2,
      skipped: 1,
      dates: ['2099-04-13', '2099-04-14']
    })

    // นำเข้าซ้ำทั้งไฟล์: ไม่มีวันใหม่ ไม่เขียนและไม่ลง audit
    expect(await importHolidays(conn.db, csv.rows, actorId, null)).toEqual({
      inserted: 0,
      skipped: 3
    })
    expect(await auditsOf('holidays_imported')).toHaveLength(1)
  })

  it('listHolidayDates คืนเฉพาะวันในช่วง', async () => {
    expect([...(await listHolidayDates(conn.db, '2099-04-01', '2099-04-13'))]).toEqual([
      '2099-04-13'
    ])
    expect((await listHolidayDates(conn.db, '2099-05-01', '2099-04-01')).size).toBe(0)
  })

  it('ลบวันหยุดแล้วลง audit พร้อมชื่อ ลบวันที่ไม่มีได้ false', async () => {
    expect(await deleteHoliday(conn.db, '2099-04-14', actorId, null)).toBe(true)
    expect(await deleteHoliday(conn.db, '2099-04-14', actorId, null)).toBe(false)
    const rows = await auditsOf('holiday_deleted')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      targetId: '2099-04-14',
      detail: { date: '2099-04-14', name: `สงกรานต์ ${tag}` }
    })
    expect((await listHolidays(conn.db, YEAR)).map((h) => h.date)).not.toContain('2099-04-14')
  })
})
