// จัดการบัญชีผู้ใช้โดยแอดมิน (ADM-4) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// แอดมินเปลี่ยน role/อีเมลไม่ได้ และปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกบัญชี role admin ไม่ได้ (สิทธิ์ซูเปอร์แอดมิน SYS-1)
// ทุกการเปลี่ยนเขียน audit (ค่าเก่า/ใหม่) ใน transaction เดียวกัน ห้ามมีรหัสผ่านหรือ hash ใน detail
import { hash } from '@node-rs/argon2'
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm'
import { createError, getRequestHeader, getRouterParam, type H3Event } from 'h3'
import { z } from 'zod'
import type { Role } from '../../shared/schemas/auth'
import { todayInBangkok } from '../../shared/schemas/log'
import type {
  AdminUserItem,
  AdminUserPage,
  UserListQuery,
  UserUpdateBody
} from '../../shared/schemas/user-admin'
import type { Db } from '../db'
import { cohorts, companies, sessions, students, users } from '../db/schema'
import { recordAudit } from './audit'
import { isLocked } from './auth'
import { generatePassword } from './import'
import { groupCondition, trackedStudent } from './overview'

// ---------- ฟังก์ชันล้วน (unit test) ----------

// escape ตัวพิเศษของ LIKE (\ % _) ให้ค้นเป็นตัวอักษรธรรมดา (escape char ตั้งต้นของ Postgres คือ \)
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&')
}

// บัญชี admin ปิดใช้งาน/เปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกได้เฉพาะซูเปอร์แอดมิน (SYS-1)
export function isProtectedRole(role: Role): boolean {
  return role === 'admin'
}

// ---------- helper ของ route ----------

// POST/PATCH รับเฉพาะ request จากหน้าเว็บเดียวกัน (แบบเดียวกับ attachments.post.ts)
export function rejectCrossSite(event: H3Event): void {
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') {
    throw createError({ statusCode: 403, message: 'ไม่มีสิทธิ์เข้าถึง' })
  }
}

// id ที่ไม่ใช่ uuid ตอบ 404 เหมือนไม่พบ
export function userIdParam(event: H3Event): string {
  const id = getRouterParam(event, 'id')
  if (!z.uuid().safeParse(id).success) {
    throw createError({ statusCode: 404, message: 'ไม่พบผู้ใช้' })
  }
  return id!
}

// แปลงผลที่ไม่สำเร็จเป็น HTTP error
const MUTATION_ERRORS = {
  not_found: { statusCode: 404, message: 'ไม่พบผู้ใช้' },
  forbidden: { statusCode: 403, message: 'บัญชีแอดมินจัดการได้เฉพาะซูเปอร์แอดมิน' },
  not_student: { statusCode: 400, message: 'รหัสนักศึกษา ตำแหน่ง และบริษัทแก้ได้เฉพาะบัญชีนักศึกษา' },
  company_not_found: { statusCode: 422, message: 'ไม่พบบริษัทที่เลือก' },
  conflict: { statusCode: 409, message: 'รหัสนักศึกษานี้ถูกใช้แล้ว' }
} as const
export function mutationError(kind: keyof typeof MUTATION_ERRORS) {
  return createError(MUTATION_ERRORS[kind])
}

// ---------- อ่าน ----------

// เลือกคอลัมน์เอง ไม่มี passwordHash ออกไปจาก service นี้
const itemFields = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  isActive: users.isActive,
  mustChangePassword: users.mustChangePassword,
  lockedUntil: users.lockedUntil,
  failedAttempts: users.failedAttempts,
  studentCode: students.studentCode,
  cohortId: students.cohortId,
  cohortName: cohorts.name,
  position: students.position,
  companyId: students.companyId,
  companyName: companies.name,
  createdAt: users.createdAt
}

function baseSelect(db: Pick<Db, 'select'>) {
  return db
    .select(itemFields)
    .from(users)
    .leftJoin(students, eq(students.userId, users.id))
    .leftJoin(cohorts, eq(cohorts.id, students.cohortId))
    .leftJoin(companies, eq(companies.id, students.companyId))
}

function toItem(r: Awaited<ReturnType<typeof baseSelect>>[number], now: Date): AdminUserItem {
  return {
    ...r,
    locked: isLocked(r.lockedUntil, now),
    lockedUntil: r.lockedUntil?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString()
  }
}

export async function listUsers(
  db: Db,
  query: UserListQuery,
  now: Date = new Date()
): Promise<AdminUserPage> {
  const pattern = query.q ? `%${escapeLike(query.q)}%` : null
  const where: SQL | undefined = and(
    query.role ? eq(users.role, query.role) : undefined,
    query.cohortId ? eq(students.cohortId, query.cohortId) : undefined,
    query.group ? and(trackedStudent, groupCondition(query.group, todayInBangkok(now))) : undefined,
    pattern
      ? or(
          ilike(users.name, pattern),
          ilike(users.email, pattern),
          ilike(students.studentCode, pattern)
        )
      : undefined
  )

  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(users)
    .leftJoin(students, eq(students.userId, users.id))
    .where(where)
  const rows = await baseSelect(db)
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  return {
    items: rows.map((r) => toItem(r, now)),
    total,
    page: query.page,
    limit: query.limit
  }
}

export async function getUser(
  db: Pick<Db, 'select'>,
  id: string,
  now: Date = new Date()
): Promise<AdminUserItem | null> {
  const [row] = await baseSelect(db).where(eq(users.id, id))
  return row ? toItem(row, now) : null
}

// ---------- เขียน ----------

export interface AdminContext {
  actorId: string
  ip?: string | null
  now?: Date
}

export type MutationResult =
  | { kind: 'ok'; user: AdminUserItem }
  | { kind: 'not_found' }
  // เป้าหมายเป็นบัญชี admin (สิทธิ์ซูเปอร์แอดมิน)
  | { kind: 'forbidden' }

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// ล็อกแถวผู้ใช้ (FOR UPDATE) กัน request พร้อมกันเขียนทับกัน
async function lockUser(tx: Tx, id: string) {
  const [row] = await tx.select().from(users).where(eq(users.id, id)).for('update')
  return row
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}

// แก้ชื่อ รหัสนักศึกษา ตำแหน่ง บริษัท (ADM-5) audit เฉพาะฟิลด์ที่เปลี่ยนจริง
export async function updateUser(
  db: Db,
  id: string,
  input: UserUpdateBody,
  { actorId, ip = null, now = new Date() }: AdminContext
): Promise<
  MutationResult | { kind: 'not_student' } | { kind: 'conflict' } | { kind: 'company_not_found' }
> {
  try {
    return await db.transaction(async (tx) => {
      const row = await lockUser(tx, id)
      if (!row) return { kind: 'not_found' }
      // แก้บัญชีแอดมินคนอื่นเป็นสิทธิ์ซูเปอร์แอดมิน แก้ชื่อตัวเองได้
      if (isProtectedRole(row.role) && row.id !== actorId) return { kind: 'forbidden' }
      const [student] = await tx.select().from(students).where(eq(students.userId, id))
      const studentOnly = [input.studentCode, input.position, input.companyId]
      if (studentOnly.some((v) => v !== undefined) && !student) {
        return { kind: 'not_student' }
      }
      // FOR SHARE กันบริษัทถูกแก้ระหว่างผูก (ไม่มีการลบบริษัท แต่ล็อกไว้ให้ชัด)
      if (input.companyId) {
        const [company] = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.id, input.companyId))
          .for('share')
        if (!company) return { kind: 'company_not_found' }
      }

      const before: Record<string, unknown> = {}
      const after: Record<string, unknown> = {}
      const diff = (key: string, oldValue: unknown, newValue: unknown) => {
        if (newValue === undefined || newValue === oldValue) return false
        before[key] = oldValue
        after[key] = newValue
        return true
      }

      if (diff('name', row.name, input.name)) {
        await tx.update(users).set({ name: input.name }).where(eq(users.id, id))
      }
      const codeChanged = diff('studentCode', student?.studentCode, input.studentCode)
      const positionChanged = diff('position', student?.position, input.position)
      const companyChanged = diff('companyId', student?.companyId, input.companyId)
      if (codeChanged || positionChanged || companyChanged) {
        await tx
          .update(students)
          .set({
            ...(codeChanged && { studentCode: input.studentCode }),
            ...(positionChanged && { position: input.position }),
            ...(companyChanged && { companyId: input.companyId })
          })
          .where(eq(students.userId, id))
      }

      if (Object.keys(after).length > 0) {
        await recordAudit(
          tx,
          'user_updated',
          { actorId, targetType: 'user', targetId: id, detail: { before, after } },
          ip
        )
      }
      return { kind: 'ok', user: (await getUser(tx, id, now))! }
    })
  } catch (e) {
    if (isUniqueViolation(e)) return { kind: 'conflict' }
    throw e
  }
}

// ปิด/เปิดใช้งาน ปิดแล้วลบทุก session ของคนนั้นใน transaction เดียวกัน (ออกจากระบบทันที)
export async function setUserActive(
  db: Db,
  id: string,
  isActive: boolean,
  { actorId, ip = null, now = new Date() }: AdminContext
): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const row = await lockUser(tx, id)
    if (!row) return { kind: 'not_found' }
    if (isProtectedRole(row.role)) return { kind: 'forbidden' }

    const revoked = isActive
      ? []
      : await tx.delete(sessions).where(eq(sessions.userId, id)).returning({ id: sessions.id })
    if (row.isActive !== isActive) {
      await tx.update(users).set({ isActive }).where(eq(users.id, id))
      await recordAudit(
        tx,
        isActive ? 'user_activated' : 'user_deactivated',
        {
          actorId,
          targetType: 'user',
          targetId: id,
          detail: {
            before: { isActive: row.isActive },
            after: { isActive },
            ...(!isActive && { sessionsRevoked: revoked.length })
          }
        },
        ip
      )
    }
    return { kind: 'ok', user: (await getUser(tx, id, now))! }
  })
}

// รีเซ็ตรหัส: สุ่มด้วย crypto คืนให้ผู้เรียกครั้งเดียว บังคับเปลี่ยนตอนล็อกอิน ปลดล็อก และลบ session เดิม
// hash ก่อนเปิด transaction เพื่อไม่ถือ lock นาน (argon2 ช้า)
export async function resetUserPassword(
  db: Db,
  id: string,
  { actorId, ip = null, now = new Date() }: AdminContext
): Promise<
  | { kind: 'ok'; user: AdminUserItem; password: string }
  | { kind: 'not_found' }
  | { kind: 'forbidden' }
> {
  const password = generatePassword()
  const passwordHash = await hash(password)
  return db.transaction(async (tx) => {
    const row = await lockUser(tx, id)
    if (!row) return { kind: 'not_found' as const }
    if (isProtectedRole(row.role)) return { kind: 'forbidden' as const }

    await tx
      .update(users)
      .set({
        passwordHash,
        mustChangePassword: true,
        failedAttempts: 0,
        lockedUntil: null
      })
      .where(eq(users.id, id))
    const revoked = await tx
      .delete(sessions)
      .where(eq(sessions.userId, id))
      .returning({ id: sessions.id })
    await recordAudit(
      tx,
      'password_reset',
      {
        actorId,
        targetType: 'user',
        targetId: id,
        detail: {
          before: {
            mustChangePassword: row.mustChangePassword,
            failedAttempts: row.failedAttempts,
            lockedUntil: row.lockedUntil?.toISOString() ?? null
          },
          after: { mustChangePassword: true, failedAttempts: 0, lockedUntil: null },
          sessionsRevoked: revoked.length
        }
      },
      ip
    )
    return { kind: 'ok' as const, user: (await getUser(tx, id, now))!, password }
  })
}

// ปลดล็อกบัญชีที่ใส่รหัสผิดเกินกำหนด (บัญชี admin ได้ forbidden)
export async function unlockUser(
  db: Db,
  id: string,
  { actorId, ip = null, now = new Date() }: AdminContext
): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const row = await lockUser(tx, id)
    if (!row) return { kind: 'not_found' }
    if (isProtectedRole(row.role)) return { kind: 'forbidden' }
    if (row.failedAttempts !== 0 || row.lockedUntil !== null) {
      await tx.update(users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(users.id, id))
      await recordAudit(
        tx,
        'account_unlocked',
        {
          actorId,
          targetType: 'user',
          targetId: id,
          detail: {
            before: {
              failedAttempts: row.failedAttempts,
              lockedUntil: row.lockedUntil?.toISOString() ?? null
            },
            after: { failedAttempts: 0, lockedUntil: null }
          }
        },
        ip
      )
    }
    return { kind: 'ok', user: (await getUser(tx, id, now))! }
  })
}
