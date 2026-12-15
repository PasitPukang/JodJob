// AUTH-2: ผู้ใช้ที่ยังไม่เปลี่ยนรหัสครั้งแรกเข้าได้แค่ /change-password
// (ด่านจริงอยู่ที่ server: requireRole ตอบ 403 ให้ผู้ใช้กลุ่มนี้)
export default defineNuxtRouteMiddleware((to) => {
  const { user } = useUserSession()
  if (to.path === '/change-password') {
    if (!user.value) return navigateTo('/login')
    return
  }
  if (user.value?.mustChangePassword) return navigateTo('/change-password')
})
