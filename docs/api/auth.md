# API ล็อกอิน (AUTH-1)

สัญญา API ระหว่างหน้า `/login` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้และแจ้งทีม Frontend

- Zod schema: `loginSchema` และชนิดข้อมูล (`AuthUser`, `LoginResponse`, `MeResponse`, `AuthErrorResponse`) อยู่ที่ `shared/schemas/auth.ts` ใช้ร่วมกันทั้งหน้าเว็บและ server
- session เป็น cookie ชื่อ `nuxt-auth-session` (sealed ด้วย `NUXT_APP_SECRET`, `HttpOnly`, `Secure`, `SameSite=Lax`, อายุ 8 ชั่วโมง) และมีแถวในตาราง `sessions` คู่กัน
- หน้าเว็บอ่านผู้ใช้ปัจจุบันจาก `GET /api/auth/me` (ตรวจตาราง sessions ทุกครั้ง) `useUserSession()` ใช้ได้เพราะ `/api/_auth/session` ถูกผูกกับตาราง sessions ผ่าน `server/plugins/session.ts`
- API ฝั่ง server ทุกตัวที่ต้องล็อกอินเรียก `requireRole(event, ...roles)` จาก `server/utils/auth.ts` ห้ามใช้ `requireUserSession()` เพราะตรวจแค่ cookie
- `POST /api/auth/login` รับเฉพาะ `Content-Type: application/json` ถ้าไม่ใช่ตอบ 415 (กัน login CSRF)

## ชนิดข้อมูลผู้ใช้ (`AuthUser`)

```ts
{
  id: string // uuid
  name: string
  email: string // ตัวพิมพ์เล็กเสมอ
  role: 'student' | 'advisor' | 'admin' | 'superadmin'
  mustChangePassword: boolean
}
```

## POST `/api/auth/login`

ล็อกอินด้วยอีเมลและรหัสผ่าน ไม่ต้องมี session มาก่อน

Body (JSON) ตรวจด้วย `loginSchema`:

| ฟิลด์      | ชนิด   | เงื่อนไข                                                  |
| ---------- | ------ | --------------------------------------------------------- |
| `email`    | string | รูปแบบอีเมล ยาวไม่เกิน 255 (server ตัดช่องว่างและแปลงเป็นตัวพิมพ์เล็กให้) |
| `password` | string | ยาว 1–200 ตัวอักษร                                         |

การตอบกลับ:

| status | body                                                                    | เมื่อไร                                                         |
| ------ | ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| 200    | `{ user: AuthUser, redirectTo }`                                        | ล็อกอินสำเร็จ และตั้ง cookie session                               |
| 400    | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }`  | body ไม่ผ่าน `loginSchema`                                       |
| 415    | `{ message: 'ต้องส่งข้อมูลเป็น JSON' }` | Content-Type ไม่ใช่ `application/json` |
| 401    | `{ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }`                                | ไม่พบอีเมล รหัสผิด หรือบัญชีถูกปิดใช้งาน (ข้อความเดียวกันทุกกรณี)       |
| 423    | `{ message: 'บัญชีถูกล็อกชั่วคราว ลองใหม่ใน N นาที', retryAfterMinutes: N }` | บัญชีถูกล็อกอยู่ หรือเพิ่งใส่รหัสผิดครบ 5 ครั้ง (มี header `Retry-After` เป็นวินาที) |
| 429    | `{ message: 'ลองบ่อยเกินไป กรุณารอ N วินาทีแล้วลองใหม่', data: { retryAfterSeconds: N } }` | เกิน rate limit (ดูหัวข้อด้านล่าง) มี header `Retry-After` เป็นวินาที |

`redirectTo`:

- `mustChangePassword = true` → `/change-password` (ทุก role)
- ไม่งั้นตาม role: `/student`, `/advisor`, `/admin` (`superadmin` ไป `/admin`)

ตัวอย่าง 200:

```json
{
  "user": {
    "id": "bda2c770-736f-49c7-89be-1fad4c90685a",
    "name": "ผู้ดูแลระบบ",
    "email": "admin@jodjob.test",
    "role": "admin",
    "mustChangePassword": true
  },
  "redirectTo": "/change-password"
}
```

กติกาการล็อกบัญชี:

- รหัสผิดแต่ละครั้งนับ `failed_attempts` เพิ่ม 1 ครบ 5 ครั้งตั้ง `locked_until = ตอนนี้ + 15 นาที` แล้วนับใหม่จาก 0 (ครั้งที่ 5 ตอบ 423 เลย)
- ระหว่างถูกล็อก ใส่รหัสถูกก็ได้ 423 (server ไม่ตรวจรหัสเลย)
- ล็อกอินสำเร็จรีเซ็ต `failed_attempts = 0` และ `locked_until = null`
- อ่านและแก้แถวผู้ใช้ใน transaction เดียว (`SELECT ... FOR UPDATE`) request ที่ยิงพร้อมกันจึงนับครั้งผิดได้ถูกต้อง
- อีเมลที่ไม่มีในระบบ server ยัง verify argon2 กับ hash ปลอม เพื่อให้เวลาตอบใกล้เคียงกรณีรหัสผิด

## POST `/api/auth/logout`

ลบแถวใน `sessions` ลบ cookie และตอบ `204` ไม่มี body เรียกซ้ำหรือเรียกตอนไม่ได้ล็อกอินก็ได้ 204

## GET `/api/auth/me`

| status | body                                     | เมื่อไร                                                        |
| ------ | ---------------------------------------- | -------------------------------------------------------------- |
| 200    | `{ user: AuthUser }`                     | session ยังใช้ได้ (ข้อมูลผู้ใช้อ่านใหม่จากฐานข้อมูล)                  |
| 401    | `{ message: 'กรุณาเข้าสู่ระบบ', ... }`      | ไม่มี cookie, logout แล้ว, session หมดอายุ หรือผู้ใช้ถูกปิดใช้งาน |

## POST `/api/auth/change-password` (AUTH-2)

รับเฉพาะ `application/json` body `{ currentPassword, newPassword, confirmPassword }` ตรวจด้วย `changePasswordSchema` (รหัสใหม่อย่างน้อย 8 ตัว ห้ามซ้ำรหัสเดิม ยืนยันต้องตรง)

| status | body                                       | เมื่อไร                               |
| ------ | ------------------------------------------ | ------------------------------------- |
| 200    | `{ user: AuthUser, redirectTo }`           | เปลี่ยนสำเร็จ ปลด `must_change_password` |
| 400    | `{ message, data: { issues } }` หรือ `{ message: 'รหัสผ่านเดิมไม่ถูกต้อง' }` | input ผิด หรือรหัสเดิมผิด |
| 401    | `{ message: 'กรุณาเข้าสู่ระบบ' }`             | ไม่มี session                          |
| 423    | `{ message, data: { retryAfterMinutes } }`  | บัญชีถูกล็อก (รหัสเดิมผิดนับรวมกับ login ครบ 5 ครั้ง) |
| 429    | `{ message, data: { retryAfterSeconds } }`  | เรียกเกิน 10 ครั้งต่อนาทีต่อผู้ใช้ (มี `Retry-After`) |
| 500    | `{ message: 'เปลี่ยนรหัสผ่านไม่สำเร็จ' }`       | ฐานข้อมูลผิดพลาด (log แค่รหัส error ไม่มี params) |
| 415    | `{ message: 'ต้องส่งข้อมูลเป็น JSON' }`       | content-type ไม่ใช่ JSON               |

เปลี่ยนสำเร็จแล้วลบทุก session ของผู้ใช้ และออก session id ใหม่ให้ cookie ปัจจุบัน

## ผู้ใช้ที่ยังไม่เปลี่ยนรหัสครั้งแรก

`requireRole()` ตอบ `403 { message: 'กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน', data: { redirectTo: '/change-password' } }`
API ที่เรียกได้มีแค่ `GET /api/auth/me`, `POST /api/auth/change-password` (ใช้ `requireLogin()`) และ logout
ฝั่งหน้าเว็บ `app/middleware/change-password.global.ts` พาไป `/change-password` ทุกหน้า

## Audit log

ทุกเหตุการณ์เขียนลง `audit_logs` พร้อม IP (ไม่เก็บรหัสผ่านเด็ดขาด) ผ่าน `server/utils/audit.ts` (`writeAudit`) หรือ `server/services/audit.ts` (`recordAudit`):

| action           | actor_id    | detail                                                          |
| ---------------- | ----------- | --------------------------------------------------------------- |
| `login_success`  | ผู้ใช้        | `{ sessionRef }` (8 ตัวแรกของ sha256 ของ session id ย้อนกลับไม่ได้) |
| `login_failed`   | ผู้ใช้หรือ null | `{ reason: 'wrong_password' \| 'locked' \| 'inactive' \| 'unknown_email', attempt?, email? }` |
| `account_locked` | ผู้ใช้        | `{ minutes: 15, lockedUntil }`                                  |
| `logout`         | ผู้ใช้        | `{ sessionRef }` (ค่าเดียวกับ `login_success` ของ session นั้น)     |
| `password_changed` | ผู้ใช้      | `{ firstChange }`                                               |
| `password_change_failed` | ผู้ใช้ | `{ reason: 'wrong_password' \| 'locked' }`                     |

แถวเก่าก่อน QA-2 เก็บ `{ sessionId }` เต็ม หน้า audit ยังปิดบังเหลือ 4 ตัวแรกเหมือนเดิม

## Security headers และ rate limit (QA-2)

Security headers ตั้งทุก route ผ่าน `routeRules` ใน `nuxt.config.ts` (ค่าอยู่ที่ `server/services/security-headers.ts`):

| header                    | ค่า                                    |
| ------------------------- | -------------------------------------- |
| `X-Frame-Options`         | `DENY` (dev: `SAMEORIGIN` ให้ Nuxt DevTools) |
| `Content-Security-Policy` | `frame-ancestors 'none'` (dev: `'self'`) |
| `X-Content-Type-Options`  | `nosniff`                              |
| `Referrer-Policy`         | `same-origin`                          |
| `Permissions-Policy`      | `camera=(), microphone=()` (ไม่ปิด geolocation เผื่องานแผนที่) |

- route rules ตั้งก่อน handler ทำงาน route ที่ตั้งเองเข้มกว่า (`GET /api/attachments/:id` ใช้ `CSP: sandbox; default-src 'none'`) จึงเขียนทับได้
- ยังไม่มี `script-src` เพราะ Nuxt ฝัง payload เป็น inline script
- HSTS ไม่ได้ตั้งในแอป ให้ reverse proxy ที่ทำ TLS ตั้ง (ดู README หัวข้อ CD)

Rate limit (`server/services/rate-limit.ts`) แบบ sliding window ในหน่วยความจำ ตรวจก่อนแตะฐานข้อมูลหรือ argon2:

| route                              | key                               | เพดาน            |
| ---------------------------------- | --------------------------------- | ---------------- |
| `POST /api/auth/login`             | IP (`requestIp`)                  | 20 ครั้ง / 1 นาที |
| `POST /api/auth/login`             | อีเมล (trim + ตัวพิมพ์เล็ก)          | 20 ครั้ง / 1 นาที |
| `POST /api/auth/change-password`   | user id                           | 10 ครั้ง / 1 นาที |

- นับทุกครั้งที่ลอง (ถูกหรือผิด) ครั้งที่ถูกปฏิเสธด้วย 429 ไม่นับ แยกจากการล็อกบัญชีใน DB ซึ่งยังทำงานเหมือนเดิม
- เพดานต่ออีเมลเท่ากับค่าสูงสุดของ `maxFailedAttempts` (20) และช่วงเวลาเท่าค่าต่ำสุดของ `lockMinutes` (1 นาที) คนอื่นจึงกันเจ้าของบัญชีออกด้วยด่านนี้ได้ไม่เร็วและไม่นานกว่าการล็อกบัญชี
- เก็บ key ได้ไม่เกิน 10,000 ต่อ limiter เกินแล้วล้าง key หมดอายุก่อน แล้วทิ้ง key ที่ไม่ได้ใช้นานสุด
- ข้อจำกัด: นับแยกต่อ process (restart แล้วนับใหม่ รันหลาย instance แต่ละตัวนับเอง)
- ข้อจำกัด: `requestIp` ใช้ IP ของ socket ไม่เชื่อ `X-Forwarded-For` ถ้าวาง reverse proxy ไว้หน้าแอป ทุกคนจะได้ IP ของ proxy และใช้เพดาน 20 ครั้ง/นาทีร่วมกัน ก่อนเปิดใช้หลัง proxy ต้องให้ `requestIp` อ่าน IP จริงจาก proxy ที่ไว้ใจได้ (`getRequestIP(event, { xForwardedFor: true })` เฉพาะเมื่อแอปรับ connection จาก proxy เท่านั้น ไม่งั้นผู้โจมตีปลอม header ได้)

## สิทธิ์ตาม role และข้อมูลนักศึกษา (AUTH-3)

- ทุก API เรียก `requireRole(event, ...roles)` role ไม่ตรงได้ `403 { message: 'ไม่มีสิทธิ์เข้าถึง' }`
- `superadmin` (SYS-1) ผ่านทุกด่านที่ระบุ `'admin'` ส่วนด่าน `requireRole(event, 'superadmin')` ผ่านเฉพาะซูเปอร์แอดมิน
- API ที่ทำงานกับข้อมูลของนักศึกษาคนใดคนหนึ่งเรียก `requireStudentAccess(event, studentId)` (`studentId` = `students.id`) ไม่ผ่านได้ 403

| ผู้ใช้     | เข้าถึงนักศึกษาได้                          |
| -------- | --------------------------------------- |
| student  | เฉพาะแถว `students` ของตัวเอง (`user_id`)   |
| advisor  | เฉพาะนักศึกษาที่ `advisor_id` เป็นตัวเอง      |
| admin    | ทุกคน                                     |
| superadmin | ทุกคน (เหมือน admin)                       |

id ที่ไม่ใช่ uuid หรือไม่พบนักศึกษาได้ 403 เหมือนกัน (ไม่บอกว่ามีนักศึกษาคนนั้นหรือไม่)
หน้าเว็บ `app/middleware/role.global.ts` กันเข้า `/student` `/advisor` `/admin` ข้าม role (ยังไม่ล็อกอินไป `/login`, `superadmin` ใช้ `/admin`)
