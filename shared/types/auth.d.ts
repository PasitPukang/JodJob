// ชนิดข้อมูล session ของ nuxt-auth-utils (ใช้ทั้งฝั่งหน้าเว็บ useUserSession() และ server)
import type { AuthUser } from '../schemas/auth'

declare module '#auth-utils' {
  // ข้อมูลที่หน้าเว็บเห็นได้: เก็บแค่ที่จำเป็น ห้ามใส่ password_hash
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface User extends AuthUser {}

  // เห็นได้เฉพาะฝั่ง server: id แถวในตาราง sessions ใช้ตรวจว่า session ยังไม่ถูก logout/หมดอายุ
  interface SecureSessionData {
    sessionId: string
  }
}

export {}
