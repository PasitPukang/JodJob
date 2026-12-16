// จัดการบัญชีผู้ใช้โดยแอดมิน (ADM-4) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// บัญชี admin/superadmin จัดการได้เฉพาะซูเปอร์แอดมิน และเปลี่ยน role/สร้างแอดมินได้เฉพาะซูเปอร์แอดมิน (SYS-1)
// ไม่มีใครจัดการบัญชีตัวเองผ่าน service นี้ได้ (ยกเว้นแก้ชื่อ) และต้องเหลือซูเปอร์แอดมินที่เปิดใช้งานอย่างน้อย 1 คน
// ทุกการเปลี่ยนเขียน audit (ค่าเก่า/ใหม่) ใน transaction เดียวกัน ห้ามมีรหัสผ่านหรือ hash ใน detail
import { hash } from '@node-rs/argon2'
import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm'
import { createError, getRequestHeader, getRouterParam, type H3Event } from 'h3'
import { z } from 'zod'
import type { Role } from '../../shared/schemas/auth'
import { todayInBangkok } from '../../shared/schemas/log'
import type {
  AdminCreateBody,
  AdminUserItem,
  AdminUserPage,
  STAFF_ROLES,
  UserListQuery,
  UserUpdateBody
} from '../../shared/schemas/user-admin'
import type { Db } from '../db'
import { cohorts, companies, presentationSlots, sessions, students, users } from '../db/schema'
import { recordAudit } from './audit'
import { isLocked } from './auth'
import { failWithoutParams } from './db-errors'
import { generatePassword } from './import'
import { groupCondition, trackedStudent } from './overview'

// ---------- ฟังก์ชันล้วน (unit test) ----------

// escape ตัวพิเศษของ LIKE (\ % _) ให้ค้นเป็นตัวอักษรธรรมดา (escape char ตั้งต้นของ Postgres คือ \)
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&')
}

// บัญชี admin/superadmin ปิดใช้งาน/เปิดใช้งาน/รีเซ็ตรหัส/ปลดล็อกได้เฉพาะซูเปอร์แอดมิน (SYS-1)
export function isProtectedRole(role: Role): boolean {
  return role === 'admin' || role === 'superadmin'
}

// actor.isSuperadmin ต้องมาจากแถวที่ล็อกในฐานข้อมูล ไม่ใช่จาก session
export function canManage(
  actor: { id: string; isSuperadmin: boolean },
  target: { id: string; role: Role }
): boolean {
  return !isProtectedRole(target.role) || (actor.isSuperadmin && actor.id !== target.id)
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
  self: { statusCode: 403, message: 'จัดการบัญชีหรือ role ของตัวเองจากหน้านี้ไม่ได้' },
  last_superadmin: { statusCode: 409, message: 'ต้องเหลือซูเปอร์แอดมินที่ใช้งานได้อย่างน้อย 1 คน' },
  not_staff: { statusCode: 400, message: 'บัญชีนักศึกษาเปลี่ยน role ไม่ได้' },
  has_assignments: {
    statusCode: 409,
    message: 'อาจารย์คนนี้ยังดูแลนักศึกษาหรือมีรอบนำเสนออยู่ ย้ายออกก่อนเปลี่ยน role'
  },
  email_taken: { statusCode: 409, message: 'อีเมลนี้ถูกใช้แล้ว' },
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
  // role ใน session ของผู้ทำ ไม่ส่ง = admin (สิทธิ์น้อยสุด) ซูเปอร์แอดมินยืนยันซ้ำจากฐานข้อมูลใน transaction
  actorRole?: Role
  ip?: string | null
  now?: Date
}

export type MutationResult =
  | { kind: 'ok'; user: AdminUserItem }
  | { kind: 'not_found' }
  // เป้าหมายเป็นบัญชี admin/superadmin แต่ผู้ทำไม่ใช่ซูเปอร์แอดมิน
  | { kind: 'forbidden' }
  // เป้าหมายคือบัญชีของผู้ทำเอง
  | { kind: 'self' }

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// ล็อกแถวผู้ใช้ (FOR UPDATE) กัน request พร้อมกันเขียนทับกัน
async function lockUser(tx: Tx, id: string) {
  const [row] = await tx.select().from(users).where(eq(users.id, id)).for('update')
  return row
}

// ซูเปอร์แอดมินที่เปิดใช้งานทุกคน ล็อกเรียงตาม id เสมอ กัน deadlock ระหว่าง transaction ที่ล็อกชุดเดียวกัน
function lockSuperadmins(tx: Tx) {
  return tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'superadmin'), eq(users.isActive, true)))
    .orderBy(asc(users.id))
    .for('update')
}

// ผู้ทำที่อ้างว่าเป็นซูเปอร์แอดมิน: ล็อกชุดซูเปอร์แอดมินก่อนแล้วค่อยล็อกเป้าหมาย และยืนยันสิทธิ์จากแถวที่ล็อกไว้
// กันซูเปอร์แอดมิน 2 คนปิด/ลดสิทธิ์กันเองพร้อมกันจนไม่เหลือใคร (คนที่ถูกปิดก่อนทำต่อไม่ได้)
async function lockForChange(tx: Tx, id: string, actorId: string, actorRole: Role) {
  const supers = actorRole === 'superadmin' ? await lockSuperadmins(tx) : []
  const row = await lockUser(tx, id)
  return {
    row,
    actor: { id: actorId, isSuperadmin: supers.some((s) => s.id === actorId) },
    activeSuperadmins: supers.length
  }
}

// ถ้าเป้าหมายเป็นซูเปอร์แอดมินที่เปิดใช้งานคนสุดท้าย ห้ามปิดหรือลดสิทธิ์
// (ปกติไม่เกิดเพราะห้ามทำกับตัวเอง แต่ตรวจซ้ำไว้กันพลาด)
function isLastSuperadmin(row: { role: Role; isActive: boolean }, activeSuperadmins: number) {
  return row.role === 'superadmin' && row.isActive && activeSuperadmins <= 1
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
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<
  MutationResult | { kind: 'not_student' } | { kind: 'conflict' } | { kind: 'company_not_found' }
> {
  try {
    return await db.transaction(async (tx) => {
      const { row, actor } = await lockForChange(tx, id, actorId, actorRole)
      if (!row) return { kind: 'not_found' }
      // แก้บัญชีแอดมินคนอื่นเป็นสิทธิ์ซูเปอร์แอดมิน แก้ชื่อตัวเองได้
      if (!canManage(actor, row) && row.id !== actorId) return { kind: 'forbidden' }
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
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<MutationResult | { kind: 'last_superadmin' }> {
  return db.transaction(async (tx) => {
    const { row, actor, activeSuperadmins } = await lockForChange(tx, id, actorId, actorRole)
    if (!row) return { kind: 'not_found' }
    if (row.id === actorId) return { kind: 'self' }
    if (!canManage(actor, row)) return { kind: 'forbidden' }
    if (!isActive && isLastSuperadmin(row, activeSuperadmins)) return { kind: 'last_superadmin' }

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
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<
  | { kind: 'ok'; user: AdminUserItem; password: string }
  | { kind: 'not_found' }
  | { kind: 'forbidden' }
  | { kind: 'self' }
> {
  const password = generatePassword()
  const passwordHash = await hash(password)
  try {
    return await db.transaction(async (tx) => {
      const { row, actor } = await lockForChange(tx, id, actorId, actorRole)
      if (!row) return { kind: 'not_found' as const }
      // รหัสของตัวเองเปลี่ยนที่ /change-password
      if (row.id === actorId) return { kind: 'self' as const }
      if (!canManage(actor, row)) return { kind: 'forbidden' as const }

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
  } catch (e) {
    // update มี password hash ใน params ห้ามโยน error ดิบไปลง log
    failWithoutParams(e, 'reset password failed', 'รีเซ็ตรหัสผ่านไม่สำเร็จ')
  }
}

// ปลดล็อกบัญชีที่ใส่รหัสผิดเกินกำหนด (บัญชี admin/superadmin เฉพาะซูเปอร์แอดมิน)
export async function unlockUser(
  db: Db,
  id: string,
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const { row, actor } = await lockForChange(tx, id, actorId, actorRole)
    if (!row) return { kind: 'not_found' }
    if (row.id === actorId) return { kind: 'self' }
    if (!canManage(actor, row)) return { kind: 'forbidden' }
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

// เปลี่ยน role (SYS-1) เฉพาะซูเปอร์แอดมิน ระหว่าง advisor/admin/superadmin เท่านั้น ห้ามเปลี่ยนของตัวเอง
// เปลี่ยนแล้วลบทุก session ของคนนั้นใน transaction เดียวกัน (สิทธิ์ใหม่มีผลตอนล็อกอินใหม่) + audit role_changed
export async function changeUserRole(
  db: Db,
  id: string,
  role: (typeof STAFF_ROLES)[number],
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<
  MutationResult | { kind: 'not_staff' } | { kind: 'last_superadmin' } | { kind: 'has_assignments' }
> {
  return db.transaction(async (tx) => {
    const { row, actor, activeSuperadmins } = await lockForChange(tx, id, actorId, actorRole)
    if (!row) return { kind: 'not_found' }
    if (row.id === actorId) return { kind: 'self' }
    if (!actor.isSuperadmin) return { kind: 'forbidden' }
    if (row.role === 'student') return { kind: 'not_staff' }
    if (row.role === role) return { kind: 'ok', user: (await getUser(tx, id, now))! }
    if (isLastSuperadmin(row, activeSuperadmins)) return { kind: 'last_superadmin' }
    // อาจารย์ที่ยังมีนักศึกษาหรือรอบนำเสนอผูกอยู่ ถ้าเปลี่ยน role ข้อมูลเหล่านั้นจะชี้ไปที่คนที่ไม่ใช่อาจารย์
    // (assignAdvisor ล็อกแถวอาจารย์ FOR SHARE จึงต้องรอ transaction นี้ ไม่มีนักศึกษาหลุดเข้ามาระหว่างตรวจ)
    if (row.role === 'advisor') {
      const [student] = await tx
        .select({ id: students.id })
        .from(students)
        .where(eq(students.advisorId, id))
        .limit(1)
      const [slot] = await tx
        .select({ id: presentationSlots.id })
        .from(presentationSlots)
        .where(eq(presentationSlots.advisorId, id))
        .limit(1)
      if (student || slot) return { kind: 'has_assignments' }
    }

    await tx.update(users).set({ role }).where(eq(users.id, id))
    const revoked = await tx
      .delete(sessions)
      .where(eq(sessions.userId, id))
      .returning({ id: sessions.id })
    await recordAudit(
      tx,
      'role_changed',
      {
        actorId,
        targetType: 'user',
        targetId: id,
        detail: { before: { role: row.role }, after: { role }, sessionsRevoked: revoked.length }
      },
      ip
    )
    return { kind: 'ok', user: (await getUser(tx, id, now))! }
  })
}

// สุ่มรหัสเริ่มต้นและ hash ก่อนเปิด transaction (argon2 ช้า) ผู้ใช้ใหม่ต้องเปลี่ยนรหัสตอนล็อกอินครั้งแรก
async function newAccount(input: AdminCreateBody, role: Role) {
  const password = generatePassword()
  return {
    password,
    values: { ...input, role, passwordHash: await hash(password), mustChangePassword: true }
  }
}

// สร้างบัญชีแอดมิน (SYS-1) เฉพาะซูเปอร์แอดมิน คืนรหัสเริ่มต้นครั้งเดียว ไม่เก็บและไม่ลง audit
export async function createAdminUser(
  db: Db,
  input: AdminCreateBody,
  { actorId, actorRole = 'admin', ip = null, now = new Date() }: AdminContext
): Promise<
  | { kind: 'ok'; user: AdminUserItem; password: string }
  | { kind: 'forbidden' }
  | { kind: 'email_taken' }
> {
  if (actorRole !== 'superadmin') return { kind: 'forbidden' }
  const { password, values } = await newAccount(input, 'admin')
  try {
    return await db.transaction(async (tx) => {
      const supers = await lockSuperadmins(tx)
      if (!supers.some((s) => s.id === actorId)) return { kind: 'forbidden' as const }
      const [created] = await tx.insert(users).values(values).returning({ id: users.id })
      await recordAudit(
        tx,
        'user_created',
        {
          actorId,
          targetType: 'user',
          targetId: created!.id,
          detail: { after: { email: input.email, name: input.name, role: 'admin' } }
        },
        ip
      )
      return { kind: 'ok' as const, user: (await getUser(tx, created!.id, now))!, password }
    })
  } catch (e) {
    if (isUniqueViolation(e)) return { kind: 'email_taken' }
    // insert มี password hash ใน params ห้ามโยน error ดิบไปลง log
    failWithoutParams(e, 'create user failed', 'สร้างบัญชีไม่สำเร็จ')
  }
}

// ซูเปอร์แอดมินคนแรก เรียกจากสคริปต์บนเซิร์ฟเวอร์เท่านั้น (server/db/create-superadmin.ts) ไม่มี API
// สร้างได้เมื่อยังไม่มีบัญชี role superadmin เลย (รวมที่ปิดใช้งาน)
export async function createFirstSuperadmin(
  db: Db,
  input: AdminCreateBody
): Promise<
  { kind: 'ok'; userId: string; password: string } | { kind: 'exists' } | { kind: 'email_taken' }
> {
  const { password, values } = await newAccount(input, 'superadmin')
  try {
    return await db.transaction(async (tx) => {
      // advisory lock กันรันสคริปต์ซ้อนกันแล้วได้ซูเปอร์แอดมิน "คนแรก" สองคน
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('jodjob:first-superadmin'))`)
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'superadmin'))
        .limit(1)
      if (existing) return { kind: 'exists' as const }
      const [created] = await tx.insert(users).values(values).returning({ id: users.id })
      await recordAudit(tx, 'user_created', {
        targetType: 'user',
        targetId: created!.id,
        detail: {
          after: { email: input.email, name: input.name, role: 'superadmin' },
          source: 'cli'
        }
      })
      return { kind: 'ok' as const, userId: created!.id, password }
    })
  } catch (e) {
    if (isUniqueViolation(e)) return { kind: 'email_taken' }
    // insert มี password hash ใน params ห้ามโยน error ดิบไปลง log
    failWithoutParams(e, 'create user failed', 'สร้างบัญชีไม่สำเร็จ')
  }
}
