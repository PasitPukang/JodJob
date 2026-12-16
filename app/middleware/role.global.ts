import { ROLES, roleHome } from '#shared/schemas/auth'

// AUTH-3: หน้า /student /advisor /admin เข้าได้เฉพาะ role นั้น (superadmin ใช้ /admin: SYS-1 และ /superadmin: SYS-4)
// ไม่ได้ล็อกอินไป /login, role ไม่ตรงไปหน้าของ role ตัวเอง (ด่านจริงอยู่ที่ API: requireRole)
export default defineNuxtRouteMiddleware((to) => {
  const area = ROLES.find((r) => to.path === `/${r}` || to.path.startsWith(`/${r}/`))
  if (!area) return
  const { user } = useUserSession()
  if (!user.value) return navigateTo('/login')
  const home = roleHome(user.value.role)
  if (area !== user.value.role && home !== area) return navigateTo(`/${home}`)
})
