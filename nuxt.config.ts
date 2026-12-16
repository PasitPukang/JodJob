// https://nuxt.com/docs/api/configuration/nuxt-config
import { SESSION_COOKIE_MAX_AGE_SECONDS } from './server/services/auth-config'
import { securityHeaders } from './server/services/security-headers'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-auth-utils'],
  css: ['~/assets/css/main.css'],
  ui: { fonts: false },
  app: {
    pageTransition: { name: 'page', mode: 'out-in' },
    head: {
      htmlAttrs: { lang: 'th' },
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Prompt:wght@400;500&display=swap'
        }
      ]
    }
  },
  // security header ทุก route (QA-2) ตอน dev ยอม iframe จาก origin เดียวกันให้ Nuxt DevTools
  routeRules: { '/**': { headers: securityHeaders() } },
  $development: { routeRules: { '/**': { headers: securityHeaders(true) } } },
  typescript: {
    strict: true
  },
  runtimeConfig: {
    // โฟลเดอร์ไฟล์แนบ (LOG-2) ตั้งด้วย NUXT_UPLOAD_DIR ว่าง = ./uploads
    uploadDir: '',
    // คำสั่ง LibreOffice ที่ใช้แปลง .docx เป็น PDF (RPT-2) ตั้งด้วย NUXT_SOFFICE_PATH
    sofficePath: 'soffice',
    // session cookie ของ nuxt-auth-utils (sealed ด้วยค่าที่ derive จาก NUXT_APP_SECRET)
    // httpOnly + sameSite lax + secure เป็นค่าเริ่มต้น ถ้าเปิดผ่าน http ที่ไม่ใช่ localhost
    // ให้ตั้ง NUXT_SESSION_COOKIE_SECURE=false (เฉพาะเครื่อง dev เท่านั้น)
    session: {
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
      cookie: {
        secure: true
      }
    }
  }
})
