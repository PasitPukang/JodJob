// SYS-4: ด่านโหมดปิดปรับปรุง (ฟังก์ชันล้วน ไม่ต่อฐานข้อมูล)
import { describe, expect, it } from 'vitest'
import { maintenanceBlocks } from '../../server/services/maintenance'

const ON = { enabled: true }

describe('maintenanceBlocks', () => {
  it('ปิดโหมดอยู่: ไม่บล็อกอะไรเลย', () => {
    expect(maintenanceBlocks('/api/logs', 'student', { enabled: false })).toBe(false)
    expect(maintenanceBlocks('/api/logs', null, { enabled: false })).toBe(false)
  })

  it('ซูเปอร์แอดมินผ่านทุก API', () => {
    expect(maintenanceBlocks('/api/admin/users', 'superadmin', ON)).toBe(false)
    expect(maintenanceBlocks('/api/superadmin/maintenance', 'superadmin', ON)).toBe(false)
  })

  it('role อื่นและคนที่ไม่ได้ล็อกอินถูกบล็อกที่ API', () => {
    for (const role of ['student', 'advisor', 'admin', null] as const) {
      expect(maintenanceBlocks('/api/logs', role, ON)).toBe(true)
      expect(maintenanceBlocks('/api/superadmin/status', role, ON)).toBe(true)
    }
    expect(maintenanceBlocks('/api', null, ON)).toBe(true)
  })

  it('allow-list: ล็อกอิน ออก session health สถานะสาธารณะ และไอคอน', () => {
    for (const p of [
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/_auth/session',
      '/api/health',
      '/api/maintenance',
      '/api/auth/me?x=1',
      '/api/_nuxt_icon/lucide.json'
    ]) {
      expect(maintenanceBlocks(p, null, ON), p).toBe(false)
    }
  })

  it('หน้าเว็บและไฟล์ static ไม่ถูกบล็อก (หน้าแจ้งแสดงฝั่ง client)', () => {
    for (const p of ['/', '/login', '/student/today', '/_nuxt/entry.abc.js', '/favicon.ico']) {
      expect(maintenanceBlocks(p, 'student', ON), p).toBe(false)
    }
  })

  it('path แปลก ๆ ที่อาจหลุด allow-list ถูกบล็อก', () => {
    for (const p of [
      '/API/logs',
      '//api/logs',
      '/api//logs',
      '/api/auth/login/../../logs',
      '/x/../api/logs',
      '/%61pi/logs',
      '/api/%2e%2e/logs',
      '/api/health/',
      '/api/health/../logs',
      '/api/auth/login%2F..%2F..%2Flogs',
      '/api/_nuxt_icon/../../logs',
      '/api/_nuxt_icon/a/b',
      '\\api\\logs',
      '/%E0%A4%A/api'
    ]) {
      expect(maintenanceBlocks(p, 'admin', ON), p).toBe(true)
    }
  })
})
