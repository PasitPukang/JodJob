// อายุ cookie ของ nuxt-auth-utils ตั้งใน nuxt.config.ts ซึ่งอ่านค่าตั้งจากฐานข้อมูลไม่ได้ จึงเป็นค่าคงที่
// ใช้ค่าสูงสุดของ sessionMaxAgeHours (72 ชม.) เป็นเพดาน อายุจริงตรวจจากแถว sessions ใน getSessionUser() ทุก request
export const SESSION_COOKIE_MAX_AGE_SECONDS = 72 * 60 * 60
