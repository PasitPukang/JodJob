# API จัดการบัญชีผู้ใช้ (ADM-4, SYS-1)

สัญญา API ระหว่างหน้า `/admin/users` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้และแจ้งทีม Frontend

- Zod schema และชนิดข้อมูลอยู่ที่ `shared/schemas/user-admin.ts` ตรรกะอยู่ที่ `server/services/users-admin.ts`
- ทุก endpoint เรียกได้เฉพาะ `admin` (`requireRole(event, 'admin')` ซึ่ง `superadmin` ผ่านด้วย) ไม่ใช่แอดมินได้ 403 ยังไม่ล็อกอินได้ 401
- `POST /api/admin/users` และ `POST /api/admin/users/:id/role` เรียกได้เฉพาะ `superadmin` (`requireRole(event, 'superadmin')`)
- POST/PATCH ที่มี header `Sec-Fetch-Site` ไม่ใช่ `same-origin` ได้ 403
- `:id` คือ `users.id` ถ้าไม่ใช่ uuid หรือไม่พบได้ 404 `{ message: 'ไม่พบผู้ใช้' }`
- **ไม่มีการลบบัญชี** ใช้ปิดใช้งานแทน
- อีเมลแก้ไม่ได้ ส่วน role เปลี่ยนผ่าน `POST /:id/role` ของซูเปอร์แอดมินเท่านั้น
- บัญชี role `admin`/`superadmin`: ปิด/เปิดใช้งาน รีเซ็ตรหัส ปลดล็อก และแก้ข้อมูล ทำได้เฉพาะซูเปอร์แอดมิน แอดมินทำได้ 403 `{ message: 'บัญชีแอดมินจัดการได้เฉพาะซูเปอร์แอดมิน' }`
- บัญชีตัวเอง: ปิด/เปิดใช้งาน รีเซ็ตรหัส ปลดล็อก และเปลี่ยน role ไม่ได้ทุก role ได้ 403 `{ message: 'จัดการบัญชีหรือ role ของตัวเองจากหน้านี้ไม่ได้' }` (แก้ชื่อตัวเองได้ เปลี่ยนรหัสใช้ `/change-password`)
- ต้องเหลือซูเปอร์แอดมินที่เปิดใช้งานอย่างน้อย 1 คน ปิดหรือลดสิทธิ์คนสุดท้ายได้ 409 `{ message: 'ต้องเหลือซูเปอร์แอดมินที่ใช้งานได้อย่างน้อย 1 คน' }`
- สิทธิ์ซูเปอร์แอดมินตรวจซ้ำจากฐานข้อมูลใน transaction (ล็อกแถวซูเปอร์แอดมินที่เปิดใช้งานทุกคน FOR UPDATE เรียงตาม id) ไม่เชื่อ role ใน session อย่างเดียว ซูเปอร์แอดมินที่ถูกปิด/ลดสิทธิ์ระหว่าง request ได้ 403
- ไม่มี `passwordHash` ในคำตอบใด ๆ

## ชนิดข้อมูล `AdminUserItem`

```ts
{
  id: string, // uuid
  email: string,
  name: string,
  role: 'student' | 'advisor' | 'admin' | 'superadmin',
  isActive: boolean,
  mustChangePassword: boolean,
  locked: boolean, // lockedUntil ยังไม่ผ่าน
  lockedUntil: string | null, // ISO 8601
  failedAttempts: number,
  studentCode: string | null, // null ถ้าไม่ใช่นักศึกษา
  cohortId: string | null,
  cohortName: string | null,
  position: string | null,
  companyId: string | null, // ADM-5
  companyName: string | null,
  createdAt: string // ISO 8601
}
```

## GET `/api/admin/users`

ค้นหาแบบแบ่งหน้า เรียงบัญชีใหม่สุดก่อน query ตรวจด้วย `userListQuerySchema` (ทุกตัวไม่บังคับ):

| ชื่อ       | ชนิด   | เงื่อนไข                                                                          |
| ---------- | ------ | --------------------------------------------------------------------------------- |
| `q`        | string | ค้นบางส่วนของชื่อ อีเมล หรือรหัสนักศึกษา ไม่สนตัวพิมพ์ ยาวไม่เกิน 100 (`%` `_` เป็นตัวอักษรธรรมดา) |
| `role`     | enum   | `student` `advisor` `admin` `superadmin`                                          |
| `cohortId` | uuid   | รุ่นของนักศึกษา                                                                    |
| `group`    | enum   | กลุ่มจากหน้าภาพรวม (ADM-6) ดู `docs/api/admin-overview.md` ได้เฉพาะนักศึกษาที่บัญชีเปิดใช้งาน |
| `page`     | int    | 1–1000 (ค่าเริ่มต้น 1)                                                              |
| `limit`    | int    | 1–100 (ค่าเริ่มต้น 20)                                                              |

ตอบ 200 `{ items: AdminUserItem[], total, page, limit }` หรือ 400 `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues } }`

## POST `/api/admin/users` (SYS-1 เฉพาะซูเปอร์แอดมิน)

สร้างบัญชีแอดมิน body ตรวจด้วย `adminCreateSchema` (strict: ส่ง `role` `password` หรือฟิลด์อื่นมาได้ 400)

| ชื่อ    | ชนิด   | เงื่อนไข                                    |
| ------- | ------ | ------------------------------------------- |
| `email` | string | รูปแบบอีเมล ไม่เกิน 255 ตัว (trim + ตัวพิมพ์เล็ก) |
| `name`  | string | 1–200 ตัว                                    |

| status | เมื่อไร                                                                |
| ------ | --------------------------------------------------------------------- |
| 201    | `{ user: AdminUserItem, password: string }` (header `Cache-Control: no-store`) |
| 400    | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues } }`                       |
| 403    | ไม่ใช่ซูเปอร์แอดมิน (หรือถูกลดสิทธิ์/ปิดไปแล้ว)                               |
| 409    | `{ message: 'อีเมลนี้ถูกใช้แล้ว' }`                                         |

- role เป็น `admin` เสมอ (ต้องการซูเปอร์แอดมินเพิ่มให้สร้างแล้วเปลี่ยน role)
- รหัสเริ่มต้น 12 ตัว สุ่มด้วย `crypto.randomInt` **แสดงครั้งเดียว** `mustChangePassword=true`
- audit `user_created` detail `{ after: { email, name, role } }` (ไม่มีรหัส)

## POST `/api/admin/users/:id/role` (SYS-1 เฉพาะซูเปอร์แอดมิน)

body `{ role: 'advisor' | 'admin' | 'superadmin' }` (strict) ตอบ 200 `AdminUserItem`

| status | เมื่อไร                                                                    |
| ------ | ------------------------------------------------------------------------- |
| 400    | body ไม่ถูกต้อง หรือเป้าหมายเป็นบัญชีนักศึกษา (`'บัญชีนักศึกษาเปลี่ยน role ไม่ได้'`) |
| 403    | ไม่ใช่ซูเปอร์แอดมิน หรือเปลี่ยน role ตัวเอง                                     |
| 409    | ซูเปอร์แอดมินคนสุดท้าย หรืออาจารย์ที่ยังมีนักศึกษา/รอบนำเสนอผูกอยู่                   |

- role เดิมซ้ำ: ตอบ 200 ไม่เปลี่ยนอะไร ไม่เขียน audit
- เปลี่ยนแล้วลบ session ทั้งหมดของผู้ใช้ใน transaction เดียวกัน (สิทธิ์ใหม่มีผลเมื่อล็อกอินใหม่)
- audit `role_changed` detail `{ before: { role }, after: { role }, sessionsRevoked }`

## ซูเปอร์แอดมินคนแรก (ไม่มี API)

สร้างด้วยคำสั่งบนเซิร์ฟเวอร์เท่านั้น สร้างได้เมื่อยังไม่มีบัญชี `superadmin` ในระบบเลย พิมพ์รหัสเริ่มต้นบน terminal ครั้งเดียว

```bash
npm run db:create-superadmin -- admin@example.com "ชื่อ"                     # dev
node .output/server/create-superadmin.mjs admin@example.com "ชื่อ"           # production image
```

audit `user_created` detail `{ after: { email, name, role: 'superadmin' }, source: 'cli' }` (actorId = null)

## GET `/api/admin/users/cohorts`

รายชื่อรุ่น `[{ id, name }]` สำหรับตัวกรอง (ชั่วคราว จนกว่า API รุ่นของแอดมินจะ merge)

## GET `/api/admin/users/:id`

ตอบ 200 `AdminUserItem`

## PATCH `/api/admin/users/:id`

body ตรวจด้วย `userUpdateSchema` (strict: ส่งฟิลด์อื่นเช่น `role` `email` มาได้ 400) ต้องมีอย่างน้อย 1 ฟิลด์

| ชื่อ          | ชนิด           | เงื่อนไข                                    |
| ------------- | -------------- | ------------------------------------------- |
| `name`        | string         | 1–200 ตัว                                    |
| `studentCode` | string         | 1–20 ตัว ไม่ซ้ำ เฉพาะบัญชีนักศึกษา              |
| `position`    | string \| null | ไม่เกิน 200 ตัว ว่างหรือ null = ลบ เฉพาะบัญชีนักศึกษา |
| `companyId`   | uuid \| null   | บริษัทที่ฝึกงาน (ADM-5) null = ไม่ผูก เฉพาะบัญชีนักศึกษา |

| status | เมื่อไร                                         |
| ------ | ---------------------------------------------- |
| 200    | `AdminUserItem` หลังแก้                         |
| 400    | body ไม่ผ่าน schema หรือแก้รหัส/ตำแหน่ง/บริษัทของบัญชีที่ไม่ใช่นักศึกษา |
| 409    | รหัสนักศึกษาซ้ำ                                  |
| 422    | `{ message: 'ไม่พบบริษัทที่เลือก' }` companyId ไม่มีในระบบ |

audit `user_updated` detail `{ before, after }` เฉพาะฟิลด์ที่เปลี่ยนจริง (ไม่เปลี่ยนอะไรไม่เขียน audit)

## POST `/api/admin/users/:id/active`

body `{ isActive: boolean }` ตอบ 200 `AdminUserItem`

- ปิดใช้งาน: ตั้ง `isActive=false` และลบ session ทั้งหมดของผู้ใช้ใน transaction เดียวกัน ผู้ใช้ออกจากระบบทันทีและล็อกอินไม่ได้
- audit `user_deactivated` / `user_activated` detail `{ before: { isActive }, after: { isActive }, sessionsRevoked? }`

## POST `/api/admin/users/:id/reset-password`

ตอบ 200 `{ password: string }` (header `Cache-Control: no-store`)

- รหัสใหม่ 12 ตัว สุ่มด้วย `crypto.randomInt` **แสดงครั้งเดียวในคำตอบนี้** ไม่เก็บและไม่ลง log/audit
- ตั้ง `mustChangePassword=true`, `failedAttempts=0`, `lockedUntil=null` และลบ session เดิมทั้งหมด
- audit `password_reset` detail `{ before: { mustChangePassword, failedAttempts, lockedUntil }, after: {...}, sessionsRevoked }`

## POST `/api/admin/users/:id/unlock`

ตั้ง `failedAttempts=0`, `lockedUntil=null` ตอบ 200 `AdminUserItem` บัญชี role `admin`/`superadmin` (ถ้าไม่ใช่ซูเปอร์แอดมิน) หรือบัญชีตัวเองได้ 403
audit `account_unlocked` detail `{ before: { failedAttempts, lockedUntil }, after: {...} }` (ไม่ได้ล็อกอยู่ไม่เขียน audit)
