// integration test ของ ADM-5 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { auditLogs, cohorts, students, users } from '../../server/db/schema'
import { createCompany, listCompanies, updateCompany } from '../../server/services/companies'
import { updateUser } from '../../server/services/users-admin'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('ADM-5 บริษัทที่ฝึกงานกับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const tag = randomUUID().slice(0, 8)
  let adminId: string
  let studentUserId: string
  let advisorId: string
  const ctx = () => ({ actorId: adminId, ip: '127.0.0.1' })

  const auditOf = (action: string, targetId: string) =>
    conn.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, action), eq(auditLogs.targetId, targetId)))

  const makeUser = async (key: string, role: 'admin' | 'advisor' | 'student') => {
    const [u] = await conn.db
      .insert(users)
      .values({
        email: `it-${tag}-${key}@jodjob.test`,
        name: `ทดสอบ ${key}`,
        role,
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning({ id: users.id })
    return u!.id
  }

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    adminId = await makeUser('admin', 'admin')
    advisorId = await makeUser('advisor', 'advisor')
    studentUserId = await makeUser('student', 'student')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${tag}`, startDate: '2026-11-01', endDate: '2027-02-28' })
      .returning()
    await conn.db
      .insert(students)
      .values({ userId: studentUserId, studentCode: `${tag}s1`, cohortId: cohort!.id })
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  const input = (name: string) => ({ name, address: null, lat: 13.7, lng: 100.5 })

  it('เพิ่มบริษัทแล้วเขียน audit และชื่อซ้ำแบบไม่สนตัวพิมพ์ได้ duplicate', async () => {
    const created = await createCompany(conn.db, input(`IT ${tag} Co`), adminId, '127.0.0.1')
    expect(created).toMatchObject({ kind: 'ok', company: { name: `IT ${tag} Co`, lat: 13.7 } })
    if (created.kind !== 'ok') return
    expect(await auditOf('company_created', created.company.id)).toHaveLength(1)

    expect(await createCompany(conn.db, input(`it ${tag} co`), adminId, null)).toEqual({
      kind: 'duplicate'
    })
  })

  it('แก้บริษัท: audit มีค่าเก่าและใหม่ ไม่พบได้ not_found', async () => {
    const created = await createCompany(conn.db, input(`IT ${tag} Edit`), adminId, null)
    if (created.kind !== 'ok') throw new Error('create failed')
    const id = created.company.id
    const updated = await updateCompany(
      conn.db,
      id,
      { name: `IT ${tag} Edited`, address: 'กรุงเทพฯ', lat: null, lng: null },
      adminId,
      null
    )
    expect(updated).toMatchObject({ kind: 'ok', company: { address: 'กรุงเทพฯ', lat: null } })
    const [audit] = await auditOf('company_updated', id)
    expect(audit!.detail).toMatchObject({
      before: { name: `IT ${tag} Edit`, lat: 13.7 },
      after: { name: `IT ${tag} Edited`, lat: null }
    })
    expect(await updateCompany(conn.db, randomUUID(), input('x'), adminId, null)).toEqual({
      kind: 'not_found'
    })
  })

  it('แก้ชื่อไปซ้ำบริษัทอื่นได้ duplicate และบันทึกโดยไม่แก้อะไรไม่ลง audit', async () => {
    const a = await createCompany(conn.db, input(`IT ${tag} Alpha`), adminId, null)
    const b = await createCompany(conn.db, input(`IT ${tag} Beta`), adminId, null)
    if (a.kind !== 'ok' || b.kind !== 'ok') throw new Error('create failed')
    expect(
      await updateCompany(conn.db, b.company.id, input(`it ${tag} alpha`), adminId, null)
    ).toEqual({ kind: 'duplicate' })

    const same = await updateCompany(conn.db, a.company.id, input(`IT ${tag} Alpha`), adminId, null)
    expect(same).toMatchObject({ kind: 'ok', company: { id: a.company.id } })
    expect(await auditOf('company_updated', a.company.id)).toHaveLength(0)
  })

  it('ผูกนักศึกษากับบริษัทผ่าน updateUser แล้วนับใน listCompanies และเอาออกได้', async () => {
    const created = await createCompany(conn.db, input(`IT ${tag} Bind`), adminId, null)
    if (created.kind !== 'ok') throw new Error('create failed')
    const companyId = created.company.id

    const result = await updateUser(conn.db, studentUserId, { companyId, position: 'Dev' }, ctx())
    expect(result).toMatchObject({
      kind: 'ok',
      user: { companyId, companyName: `IT ${tag} Bind`, position: 'Dev' }
    })
    const listed = (await listCompanies(conn.db)).find((c) => c.id === companyId)
    expect(listed?.studentCount).toBe(1)
    const [audit] = await auditOf('user_updated', studentUserId)
    expect(audit!.detail).toMatchObject({ after: { companyId } })

    const cleared = await updateUser(conn.db, studentUserId, { companyId: null }, ctx())
    expect(cleared).toMatchObject({ kind: 'ok', user: { companyId: null, companyName: null } })
  })

  it('บริษัทที่ไม่มีได้ company_not_found และบัญชีที่ไม่ใช่นักศึกษาได้ not_student', async () => {
    expect(await updateUser(conn.db, studentUserId, { companyId: randomUUID() }, ctx())).toEqual({
      kind: 'company_not_found'
    })
    expect(await updateUser(conn.db, advisorId, { companyId: null }, ctx())).toEqual({
      kind: 'not_student'
    })
  })
})
