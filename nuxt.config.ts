// https://nuxt.com/docs/api/configuration/nuxt-config
import { SESSION_MAX_AGE_SECONDS } from './server/services/auth-config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-auth-utils'],
  css: ['~/assets/css/main.css'],
  typescript: {
    strict: true
  },
  runtimeConfig: {
    // session cookie ของ nuxt-auth-utils (sealed ด้วยค่าที่ derive จาก NUXT_APP_SECRET)
    // httpOnly + sameSite lax + secure เป็นค่าเริ่มต้น ถ้าเปิดผ่าน http ที่ไม่ใช่ localhost
    // ให้ตั้ง NUXT_SESSION_COOKIE_SECURE=false (เฉพาะเครื่อง dev เท่านั้น)
    session: {
      maxAge: SESSION_MAX_AGE_SECONDS,
      cookie: {
        secure: true
      }
    }
  }
})
