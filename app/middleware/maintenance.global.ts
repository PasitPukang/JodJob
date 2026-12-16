import type { MaintenanceState } from '#shared/schemas/system-status'
import { MAINTENANCE_DEFAULT_MESSAGE } from '#shared/schemas/system-status'

// SYS-4: ระหว่างปิดปรับปรุง คนที่ไม่ใช่ซูเปอร์แอดมินเห็นหน้าแจ้ง (app/error.vue) ยกเว้นหน้า /login
// เพื่อให้ซูเปอร์แอดมินล็อกอินได้ ด่านจริงอยู่ที่ server/middleware/maintenance.ts (API ตอบ 503)
export default defineNuxtRouteMiddleware(async (to) => {
  const state = useState<MaintenanceState | null>('maintenance', () => null)
  try {
    state.value = await $fetch<MaintenanceState>('/api/maintenance')
  } catch {
    return // อ่านสถานะไม่ได้ ให้หน้าเว็บทำงานตามปกติ
  }
  if (!state.value.enabled || to.path === '/login') return
  if (useUserSession().user.value?.role === 'superadmin') return
  const message = state.value.message || MAINTENANCE_DEFAULT_MESSAGE
  return createError({ statusCode: 503, message, data: { maintenance: true }, fatal: true })
})
