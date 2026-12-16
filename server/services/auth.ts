// ตรรกะล็อกอิน/ล็อกบัญชี/session (AUTH-1) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// route ใน server/api/auth/* เป็นแค่ตัวกลางเรียกฟังก์ชันในไฟล์นี้
import { createHash } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import { and, eq, gt } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../db'
import { sessions, students, users } from '../db/schema'
import type {
  AuthUser,
  ChangePasswordBody,
  LoginBody,
  LoginRedirect,
  Role
} from '../../shared/schemas/auth'
import { roleHome } from '../../shared/schemas/auth'
import type { Settings } from '../../shared/schemas/settings'
import { recordAudit } from './audit'
import { failWithoutParams } from './db-errors'
import { getSettings } from './settings'

// นโยบายล็อกบัญชีจากค่าตั้ง (SYS-2) อ่านด้วย getSettings() ทุก request
export type LockPolicy = Pick<Settings, 'maxFailedAttempts' | 'lockMinutes'>

export const INVALID_CREDENTIALS_MESSAGE = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
export const lockedMessage = (minutes: number) => `บัญชีถูกล็อกชั่วคราว ลองใหม่ใน ${minutes} นาที`

// ---------- ฟังก์ชันล้วน (unit test) ----------

export function redirectFor(user: Pick<AuthUser, 'role' | 'mustChangePassword'>): LoginRedirect {
  if (user.mustChangePassword) return '/change-password'
  return `/${roleHome(user.role)}`
}

// ตัวอ้างอิง session สำหรับ audit log: 8 ตัวแรกของ sha256 ย้อนกลับเป็น session id ไม่ได้
// (id เต็มใช้แทน cookie ได้ถ้าหลุดพร้อม NUXT_APP_SECRET จึงไม่เก็บใน audit_logs)
export function sessionRef(sessionId: string): string {
  return createHash('sha256').update(sessionId).digest('hex').slice(0, 8)
}

export function isLocked(lockedUntil: Date | null, now: Date): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime()
}

// นาทีที่ต้องรอ ปัดขึ้น และอย่างน้อย 1 นาที
export function retryAfterMinutes(lockedUntil: Date, now: Date): number {
  const ms = lockedUntil.getTime() - now.getTime()
  return Math.max(1, Math.ceil(ms / 60_000))
}

// สถานะถัดไปเมื่อใส่รหัสผิด: ครบ maxFailedAttempts ครั้งล็อก lockMinutes นาทีแล้วนับใหม่จาก 0
// failedAttempts เดิมที่เกินเพดานใหม่ (ซูเปอร์แอดมินเพิ่งลดค่า) ล็อกทันทีที่ผิดครั้งถัดไป
export function nextFailedState(
  failedAttempts: number,
  now: Date,
  policy: LockPolicy
): { failedAttempts: number; lockedUntil: Date | null; locked: boolean } {
  const attempts = failedAttempts + 1
  if (attempts >= policy.maxFailedAttempts) {
    return {
      failedAttempts: 0,
      lockedUntil: new Date(now.getTime() + policy.lockMinutes * 60_000),
      locked: true
    }
  }
  return { failedAttempts: attempts, lockedUntil: null, locked: false }
}

export type LoginResult =
  | { kind: 'ok'; user: AuthUser; sessionId: string; expiresAt: Date }
  | { kind: 'invalid' }
  | { kind: 'locked'; retryAfterMinutes: number }

// แปลงผลล็อกอินเป็น HTTP status + body ตามสัญญาใน docs/api/auth.md
export function loginResponse(result: LoginResult) {
  switch (result.kind) {
    case 'ok':
      return {
        status: 200,
        body: { user: result.user, redirectTo: redirectFor(result.user) }
      } as const
    case 'locked':
      return {
        status: 423,
        body: {
          message: lockedMessage(result.retryAfterMinutes),
          retryAfterMinutes: result.retryAfterMinutes
        }
      } as const
    case 'invalid':
      return { status: 401, body: { message: INVALID_CREDENTIALS_MESSAGE } } as const
  }
}

// ---------- ฟังก์ชันที่ใช้ฐานข้อมูล ----------

// hash ปลอมไว้ verify เมื่อไม่พบอีเมล ให้เวลาตอบใกล้เคียงกรณีรหัสผิด (กันเดาว่ามีอีเมลนี้ไหม)
let dummyHash: Promise<string> | undefined
function getDummyHash(): Promise<string> {
  dummyHash ??= hash('jodjob-dummy-password-for-timing')
  return dummyHash
}

async function safeVerify(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password)
  } catch {
    // hash เสียหรือรูปแบบผิด ถือว่ารหัสไม่ถูก
    return false
  }
}

function toAuthUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    mustChangePassword: row.mustChangePassword
  }
}

export interface LoginContext {
  ip?: string | null
  now?: Date
}

export async function login(
  db: Db,
  input: LoginBody,
  { ip = null, now = new Date() }: LoginContext = {}
): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase()
  const settings = await getSettings(db)

  // ล็อกแถวผู้ใช้ (FOR UPDATE) ตลอดการตรวจ: request ที่ยิงพร้อมกันต้องรอคิว นับครั้งผิดไม่หลุด
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(users).where(eq(users.email, email)).for('update')

    if (!row) {
      await safeVerify(await getDummyHash(), input.password)
      await recordAudit(
        tx,
        'login_failed',
        { targetType: 'user', detail: { email, reason: 'unknown_email' } },
        ip
      )
      return { kind: 'invalid' }
    }

    const target = { actorId: row.id, targetType: 'user', targetId: row.id }

    if (!row.isActive) {
      // ผู้ใช้ที่ถูกปิดใช้งานตอบเหมือนรหัสผิด (verify ด้วยให้เวลาเท่ากัน) และไม่นับครั้งผิด
      await safeVerify(row.passwordHash, input.password)
      await recordAudit(tx, 'login_failed', { ...target, detail: { reason: 'inactive' } }, ip)
      return { kind: 'invalid' }
    }

    // ล็อกอยู่: ไม่ verify รหัสเลย (กันเดารหัสระหว่างถูกล็อก)
    if (isLocked(row.lockedUntil, now)) {
      await recordAudit(tx, 'login_failed', { ...target, detail: { reason: 'locked' } }, ip)
      return { kind: 'locked', retryAfterMinutes: retryAfterMinutes(row.lockedUntil!, now) }
    }

    const ok = await safeVerify(row.passwordHash, input.password)

    if (!ok) {
      const next = nextFailedState(row.failedAttempts, now, settings)
      await tx
        .update(users)
        .set({ failedAttempts: next.failedAttempts, lockedUntil: next.lockedUntil })
        .where(eq(users.id, row.id))
      await recordAudit(
        tx,
        'login_failed',
        {
          ...target,
          detail: {
            reason: 'wrong_password',
            attempt: next.locked ? row.failedAttempts + 1 : next.failedAttempts
          }
        },
        ip
      )
      if (next.locked) {
        await recordAudit(
          tx,
          'account_locked',
          {
            ...target,
            detail: { minutes: settings.lockMinutes, lockedUntil: next.lockedUntil!.toISOString() }
          },
          ip
        )
        return { kind: 'locked', retryAfterMinutes: settings.lockMinutes }
      }
      return { kind: 'invalid' }
    }

    await tx.update(users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(users.id, row.id))

    const expiresAt = new Date(now.getTime() + settings.sessionMaxAgeHours * 3_600_000)
    const [session] = await tx
      .insert(sessions)
      .values({ userId: row.id, expiresAt, ip: ip ? ip.slice(0, 45) : null })
      .returning({ id: sessions.id })

    await recordAudit(
      tx,
      'login_success',
      { ...target, detail: { sessionRef: sessionRef(session!.id) } },
      ip
    )

    return { kind: 'ok', user: toAuthUser(row), sessionId: session!.id, expiresAt }
  })
}

// ผู้ใช้ของ session ที่ยังใช้ได้ (แถวยังอยู่ ยังไม่หมดอายุ และผู้ใช้ยังเปิดใช้งาน) ไม่งั้นได้ null
// ตรวจอายุจาก created_at กับค่าตั้ง sessionMaxAgeHours ปัจจุบันด้วย ลดค่าแล้ว session เก่าหมดอายุทันที
// (เพิ่มค่าไม่ยืด session เดิม เพราะ expires_at ยังเป็นเพดาน)
export async function getSessionUser(
  db: Db,
  sessionId: string,
  now: Date = new Date()
): Promise<AuthUser | null> {
  const { sessionMaxAgeHours } = await getSettings(db)
  const createdAfter = new Date(now.getTime() - sessionMaxAgeHours * 3_600_000)
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.id, sessionId),
        gt(sessions.expiresAt, now),
        gt(sessions.createdAt, createdAfter),
        eq(users.isActive, true)
      )
    )
  return row ? toAuthUser(row.user) : null
}

// คืน true ถ้าลบแถวได้จริง ใช้กัน audit logout ซ้ำเมื่อส่ง cookie เก่ามาอีกครั้ง
export async function deleteSession(db: Db, sessionId: string): Promise<boolean> {
  const rows = await db
    .delete(sessions)
    .where(eq(sessions.id, sessionId))
    .returning({ id: sessions.id })
  return rows.length > 0
}

// login รับเฉพาะ JSON: ฟอร์ม HTML ข้ามเว็บส่ง application/json ไม่ได้ถ้าไม่ผ่าน CORS preflight
export function isJsonContentType(contentType: string | undefined | null): boolean {
  return (contentType ?? '').split(';')[0]!.trim().toLowerCase() === 'application/json'
}

// ตรวจผู้ใช้ คืนสถานะที่ควรตอบ (null = ผ่าน)
// 'must_change_password' = ยังไม่เปลี่ยนรหัสครั้งแรก (AUTH-2) ใช้งานได้เฉพาะ API ที่ส่ง allowMustChange
export function roleCheck(
  user: AuthUser | null,
  roles: readonly Role[],
  allowMustChange = false
): 401 | 403 | 'must_change_password' | null {
  if (!user) return 401
  if (user.mustChangePassword && !allowMustChange) return 'must_change_password'
  if (roles.length === 0 || roles.includes(user.role)) return null
  // superadmin ผ่านทุกด่านของ admin (SYS-1)
  return user.role === 'superadmin' && roles.includes('admin') ? null : 403
}

export type ChangePasswordResult =
  | { kind: 'ok'; user: AuthUser; sessionId: string }
  | { kind: 'invalid' }
  | { kind: 'locked'; retryAfterMinutes: number }

// เปลี่ยนรหัส (AUTH-2): ตรวจรหัสเดิม hash ใหม่ ปลด must_change_password
// รหัสเดิมผิดนับรวมกับ failed_attempts ของ login (ครบ maxFailedAttempts ครั้งล็อก) กันคนถือ cookie เดารหัส
// สำเร็จแล้วลบทุก session ของผู้ใช้และออก session ใหม่ (หมุน id กัน cookie เก่าที่หลุดไป)
// newPassword ไม่ซ้ำ currentPassword ตรวจแล้วใน changePasswordSchema และ currentPassword ถูก verify ที่นี่
export async function changePassword(
  db: Db,
  userId: string,
  input: ChangePasswordBody,
  { ip = null, now = new Date() }: LoginContext = {}
): Promise<ChangePasswordResult> {
  const settings = await getSettings(db)
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.select().from(users).where(eq(users.id, userId)).for('update')
      if (!row) return { kind: 'invalid' }
      const target = { actorId: userId, targetType: 'user', targetId: userId }

      if (isLocked(row.lockedUntil, now)) {
        await recordAudit(
          tx,
          'password_change_failed',
          { ...target, detail: { reason: 'locked' } },
          ip
        )
        return { kind: 'locked', retryAfterMinutes: retryAfterMinutes(row.lockedUntil!, now) }
      }

      if (!(await safeVerify(row.passwordHash, input.currentPassword))) {
        const next = nextFailedState(row.failedAttempts, now, settings)
        await tx
          .update(users)
          .set({ failedAttempts: next.failedAttempts, lockedUntil: next.lockedUntil })
          .where(eq(users.id, userId))
        await recordAudit(
          tx,
          'password_change_failed',
          { ...target, detail: { reason: 'wrong_password' } },
          ip
        )
        if (next.locked) {
          await recordAudit(
            tx,
            'account_locked',
            {
              ...target,
              detail: {
                minutes: settings.lockMinutes,
                lockedUntil: next.lockedUntil!.toISOString()
              }
            },
            ip
          )
          return { kind: 'locked', retryAfterMinutes: settings.lockMinutes }
        }
        return { kind: 'invalid' }
      }

      const [updated] = await tx
        .update(users)
        .set({
          passwordHash: await hash(input.newPassword),
          mustChangePassword: false,
          failedAttempts: 0,
          lockedUntil: null
        })
        .where(eq(users.id, userId))
        .returning()
      await tx.delete(sessions).where(eq(sessions.userId, userId))
      const [session] = await tx
        .insert(sessions)
        .values({
          userId,
          expiresAt: new Date(now.getTime() + settings.sessionMaxAgeHours * 3_600_000),
          ip: ip ? ip.slice(0, 45) : null
        })
        .returning({ id: sessions.id })
      await recordAudit(
        tx,
        'password_changed',
        { ...target, detail: { firstChange: row.mustChangePassword } },
        ip
      )
      return { kind: 'ok', user: toAuthUser(updated!), sessionId: session!.id }
    })
  } catch (e) {
    // update มี password hash ใน params ห้ามโยน error ดิบไปลง log
    failWithoutParams(e, 'change password failed', 'เปลี่ยนรหัสผ่านไม่สำเร็จ')
  }
}

// ---------- สิทธิ์ระดับข้อมูลนักศึกษา (AUTH-3) ----------

export interface StudentOwner {
  userId: string
  advisorId: string | null
}

// แอดมินเข้าได้ทุกคน นักศึกษาเข้าได้เฉพาะของตัวเอง อาจารย์เข้าได้เฉพาะนักศึกษาที่ตัวเองดูแล
export function studentAccessCheck(user: AuthUser, student: StudentOwner | null): boolean {
  if (!student) return false
  if (user.role === 'admin' || user.role === 'superadmin') return true
  if (user.role === 'student') return student.userId === user.id
  return user.role === 'advisor' && student.advisorId === user.id
}

// studentId คือ students.id ไม่ใช่ uuid หรือไม่พบนักศึกษา = ไม่มีสิทธิ์ (ไม่บอกว่ามีหรือไม่มีในระบบ)
export async function canAccessStudent(
  db: Db,
  user: AuthUser,
  studentId: string
): Promise<boolean> {
  if (!z.uuid().safeParse(studentId).success) return false
  const [row] = await db
    .select({ userId: students.userId, advisorId: students.advisorId })
    .from(students)
    .where(eq(students.id, studentId))
  return studentAccessCheck(user, row ?? null)
}
