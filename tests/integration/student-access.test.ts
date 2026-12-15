// integration test ของ AUTH-3 กับ PostgreSQL จริง: รัน `npm run test:integration` (ต้องตั้ง DATABASE_URL)
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../server/db'
import { cohorts, students, users } from '../../server/db/schema'
import { canAccessStudent } from '../../server/services/auth'
import type { AuthUser, Role } from '../../shared/schemas/auth'

const databaseUrl = process.env.DATABASE_URL

describe.skipIf(!databaseUrl)('AUTH-3 canAccessStudent กับฐานข้อมูลจริง', () => {
  let conn: ReturnType<typeof createDb>
  const u: Record<'owner' | 'other' | 'advisor' | 'otherAdvisor' | 'admin', AuthUser> = {} as never
  let studentId: string

  // users/students ลบไม่ได้เพราะ FK แบบ restrict จึงใช้ค่าสุ่มต่อรอบ
  async function createUser(role: Role): Promise<AuthUser> {
    const [row] = await conn.db
      .insert(users)
      .values({
        email: `it-${randomUUID()}@jodjob.test`,
        name: `ทดสอบ ${role}`,
        role,
        passwordHash: 'not-used',
        mustChangePassword: false
      })
      .returning()
    return { id: row!.id, name: row!.name, email: row!.email, role, mustChangePassword: false }
  }

  beforeAll(async () => {
    conn = createDb(databaseUrl!, { max: 2, onnotice: () => {} })
    u.owner = await createUser('student')
    u.other = await createUser('student')
    u.advisor = await createUser('advisor')
    u.otherAdvisor = await createUser('advisor')
    u.admin = await createUser('admin')
    const [cohort] = await conn.db
      .insert(cohorts)
      .values({ name: `it-${randomUUID()}`, startDate: '2026-06-01', endDate: '2026-09-30' })
      .returning()
    const [row] = await conn.db
      .insert(students)
      .values({
        userId: u.owner.id,
        studentCode: `it${randomUUID().slice(0, 12)}`,
        cohortId: cohort!.id,
        advisorId: u.advisor.id
      })
      .returning()
    studentId = row!.id
  })

  afterAll(async () => {
    await conn?.client.end()
  })

  it('เจ้าของ อาจารย์ที่ดูแล และแอดมินเข้าได้', async () => {
    for (const who of [u.owner, u.advisor, u.admin]) {
      expect(await canAccessStudent(conn.db, who, studentId)).toBe(true)
    }
  })

  it('อาจารย์ที่ไม่ได้ดูแล และนักศึกษาคนอื่นเข้าไม่ได้ (403)', async () => {
    expect(await canAccessStudent(conn.db, u.otherAdvisor, studentId)).toBe(false)
    expect(await canAccessStudent(conn.db, u.other, studentId)).toBe(false)
  })

  it('id ที่ไม่มีอยู่หรือไม่ใช่ uuid ได้ false โดยไม่ throw', async () => {
    expect(await canAccessStudent(conn.db, u.admin, randomUUID())).toBe(false)
    expect(await canAccessStudent(conn.db, u.admin, 'not-a-uuid')).toBe(false)
  })
})
