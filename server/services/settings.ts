// อ่านและเขียนค่าตั้งของระบบ (SYS-2, SYS-4) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// ไฟล์นี้เป็นสัญญาร่วมของ SYS-2 และ SYS-4 ห้ามแก้แยกกันในสอง branch
import { eq } from 'drizzle-orm'
import {
  SETTING_DEFAULTS,
  SETTING_SCHEMAS,
  isSettingKey,
  type SettingKey,
  type SettingValue,
  type Settings
} from '../../shared/schemas/settings'
import type { Db } from '../db'
import { systemSettings } from '../db/schema'
import { recordAudit } from './audit'

// cache สั้นในหน่วยความจำของ process updateSettings ล้างหลัง commit
// shortcut: ถ้ารันหลาย instance ค่าใหม่จะถึง instance อื่นภายใน CACHE_MS ถ้าต้องทันทีทุก instance ใช้ LISTEN/NOTIFY
const CACHE_MS = 5_000
let cache: { at: number; value: Settings } | null = null
// เพิ่มทุกครั้งที่ล้าง cache: อ่านที่เริ่มก่อนล้างและจบหลังล้างจะไม่เขียนค่าเก่ากลับเข้า cache
let generation = 0

export function clearSettingsCache(): void {
  generation++
  cache = null
}

// แถวที่ค่าไม่ผ่าน schema (เช่นช่วงค่าเปลี่ยนในโค้ดรุ่นใหม่) ใช้ค่าเริ่มต้นแทน ระบบไม่ล่ม
export async function getSettings(db: Db, now = Date.now()): Promise<Settings> {
  if (cache && now - cache.at < CACHE_MS) return cache.value
  const startedAt = generation
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
  const value: Settings = structuredClone(SETTING_DEFAULTS)
  for (const row of rows) {
    if (!isSettingKey(row.key)) continue
    const parsed = SETTING_SCHEMAS[row.key].safeParse(row.value)
    if (parsed.success) (value as Record<SettingKey, unknown>)[row.key] = parsed.data
  }
  if (startedAt === generation) cache = { at: now, value }
  return value
}

export async function getSetting<K extends SettingKey>(db: Db, key: K): Promise<SettingValue<K>> {
  return (await getSettings(db))[key]
}

export type SettingsPatch = Partial<Settings>

// เขียนหลายค่าใน transaction เดียว พร้อม audit setting_updated ต่อคีย์ (ค่าเก่าและใหม่)
// patch ต้องผ่าน Zod มาแล้ว (route ใช้ settingsPatchSchema) ค่าที่เท่าเดิมไม่เขียนและไม่ลง audit
// ล้าง cache หลัง commit เท่านั้น ไม่ให้ request อื่นอ่านค่าเก่าเข้า cache ระหว่าง transaction
// คืนรายชื่อคีย์ที่เปลี่ยนจริง
export async function updateSettings(
  db: Db,
  patch: SettingsPatch,
  actorId: string,
  ip: string | null
): Promise<SettingKey[]> {
  const changed = await db.transaction(async (tx) => {
    const out: SettingKey[] = []
    for (const key of Object.keys(patch).filter(isSettingKey)) {
      const value = patch[key]
      if (value === undefined) continue
      const [row] = await tx
        .select({ value: systemSettings.value })
        .from(systemSettings)
        .where(eq(systemSettings.key, key))
        .for('update')
      const before = row ? row.value : SETTING_DEFAULTS[key]
      if (JSON.stringify(before) === JSON.stringify(value)) continue
      await tx
        .insert(systemSettings)
        .values({ key, value, updatedBy: actorId })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: { value, updatedBy: actorId, updatedAt: new Date() }
        })
      await recordAudit(
        tx,
        'setting_updated',
        { actorId, targetType: 'setting', detail: { key, before, after: value } },
        ip
      )
      out.push(key)
    }
    return out
  })
  if (changed.length) clearSettingsCache()
  return changed
}
