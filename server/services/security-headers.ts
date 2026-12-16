// security header ของทุก response (QA-2) ใช้ใน routeRules ของ nuxt.config.ts จึงห้าม import อะไรของ runtime
// route rules ตั้ง header ก่อน handler ทำงาน handler ที่ตั้งค่าเข้มกว่าเอง (เช่น CSP sandbox ของ
// /api/attachments/:id) จึงเขียนทับได้ตามเดิม
// ยังไม่ใส่ script-src: Nuxt ฝัง payload เป็น inline script ใส่แล้วหน้าเว็บพัง
// HSTS ให้ reverse proxy ที่ทำ TLS เป็นคนตั้ง (ดู README หัวข้อ deploy)
export function securityHeaders(dev = false): Record<string, string> {
  // dev: Nuxt DevTools เปิดหน้าตัวเองใน iframe จาก origin เดียวกัน จึงยอมแค่ same-origin
  const frame = dev ? 'SAMEORIGIN' : 'DENY'
  return {
    'X-Frame-Options': frame,
    'Content-Security-Policy': `frame-ancestors ${dev ? "'self'" : "'none'"}`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    // geolocation ไม่ปิด เผื่อแผนที่ (MAP) ต้องใช้ตำแหน่งปัจจุบัน
    'Permissions-Policy': 'camera=(), microphone=()'
  }
}
