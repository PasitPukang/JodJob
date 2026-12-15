// ค่าคงที่ของระบบล็อกอิน แยกไฟล์ไว้ให้ nuxt.config.ts import ได้โดยไม่ดึง argon2/drizzle เข้ามา
export const MAX_FAILED_ATTEMPTS = 5
export const LOCK_MINUTES = 15
// อายุ session (cookie และแถวใน sessions) 8 ชั่วโมง
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60
