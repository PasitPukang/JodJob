// สถานะระบบและด่านโหมดปิดปรับปรุง (SYS-4)
import { sql } from 'drizzle-orm'
import pkg from '../../package.json'
import type { Role } from '../../shared/schemas/auth'
import type { SystemStatus } from '../../shared/schemas/system-status'
import type { Db } from '../db'
import { attachments } from '../db/schema'
import { getSetting } from './settings'

// API ที่ทุกคนเรียกได้ระหว่างปิดปรับปรุง: ล็อกอิน/ออก/session (ซูเปอร์แอดมินต้องล็อกอินได้),
// health, สถานะ maintenance สาธารณะ และไอคอนของ Nuxt UI (หน้าแจ้งต้องแสดงได้)
const ALLOWED = new Set([
  '/api/health',
  '/api/maintenance',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
  '/api/_auth/session'
])
const ICON = /^\/api\/_nuxt_icon\/[\w-]+(\.json)?$/

// true = ตอบ 503 ให้ request นี้ ตรวจ path ดิบแบบตรงตัว (ไม่ normalize) สำหรับ allow-list
// แต่การตัดสินว่าเป็น API ใช้ path ที่ decode และตัวพิมพ์เล็กแล้ว และนับทุก path ที่มี segment "api"
// เพื่อไม่ต้องเดาว่า router ตีความ //, ../, %xx หรือตัวพิมพ์ใหญ่อย่างไร (บล็อกเกินดีกว่าหลุด)
export function maintenanceBlocks(
  path: string,
  role: Role | null,
  maintenance: { enabled: boolean }
): boolean {
  if (!maintenance.enabled || role === 'superadmin') return false
  const raw = path.split('?')[0] ?? ''
  if (ALLOWED.has(raw) || ICON.test(raw)) return false
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return true
  }
  return /(^|[/\\])api([/\\]|$)/.test(decoded.toLowerCase())
}

export async function getSystemStatus(db: Db): Promise<SystemStatus> {
  // requireRole ของ route ต่อฐานข้อมูลมาแล้ว ถ้าฐานข้อมูลล่ม request จบก่อนถึงตรงนี้
  const started = performance.now()
  await db.execute(sql`select 1`)
  const latencyMs = Math.round(performance.now() - started)
  const [row] = await db.execute<{ server_version: string }>(sql`show server_version`)
  const [usage] = await db
    .select({
      count: sql<number>`count(*)`.mapWith(Number),
      totalBytes: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)`.mapWith(Number)
    })
    .from(attachments)
  return {
    db: { latencyMs, version: row?.server_version ?? null },
    // BUILD_COMMIT ตั้งตอน build/deploy (ไม่ตั้ง = null)
    app: { version: pkg.version, commit: process.env.BUILD_COMMIT || null },
    attachments: usage ?? { count: 0, totalBytes: 0 },
    maintenance: await getSetting(db, 'maintenance')
  }
}
