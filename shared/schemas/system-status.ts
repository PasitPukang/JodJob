// ชนิดข้อมูลของหน้าสถานะระบบและโหมดปิดปรับปรุง (SYS-4)
import type { SettingValue } from './settings'

export type MaintenanceState = SettingValue<'maintenance'>

export const MAINTENANCE_DEFAULT_MESSAGE = 'ระบบปิดปรับปรุงชั่วคราว กรุณากลับมาใหม่ภายหลัง'

export interface SystemStatus {
  db: { latencyMs: number; version: string | null }
  app: { version: string; commit: string | null }
  attachments: { count: number; totalBytes: number }
  maintenance: MaintenanceState
}
