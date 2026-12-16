# API จัดการบัญชีผู้ใช้ (ADM-4)

สัญญา API ระหว่างหน้า `/admin/users` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้และแจ้งทีม Frontend

- Zod schema และชนิดข้อมูลอยู่ที่ `shared/schemas/user-admin.ts` ตรรกะอยู่ที่ `server/services/users-admin.ts`
- ทุก endpoint เรียกได้เฉพาะ `admin` (`requireRole(event, 'admin')`) ไม่ใช่แอดมินได้ 403 ยังไม่ล็อกอินได้ 401
- POST/PATCH ที่มี header `Sec-Fetch-Site` ไม่ใช่ `same-origin` ได้ 403
- `:id` คือ `users.id` ถ้าไม่ใช่ uuid หรือไม่พบได้ 404 `{ message: 'ไม่พบผู้ใช้' }`
- **ไม่มีการลบบัญชี** ใช้ปิดใช้งานแทน
- แอดมินแก้ role และอีเมลไม่ได้ และปิด/เปิดใช้งาน รีเซ็ตรหัส หรือปลดล็อกบัญชี role `admin` (รวมตัวเอง) ไม่ได้ และแก้ข้อมูลแอดมินคนอื่นไม่ได้ (แก้ชื่อตัวเองได้) ได้ 403 `{ message: 'บัญชีแอดมินจัดการได้เฉพาะซูเปอร์แอดมิน' }` (SYS-1)
- ไม่มี `passwordHash` ในคำตอบใด ๆ

## ชนิดข้อมูล `AdminUserItem`

```ts
{
  id: string, // uuid
  email: string,
  name: string,
  role: 'student' | 'advisor' | 'admin',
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
| `role`     | enum   | `student` `advisor` `admin`                                                       |
| `cohortId` | uuid   | รุ่นของนักศึกษา                                                                    |
| `group`    | enum   | กลุ่มจากหน้าภาพรวม (ADM-6) ดู `docs/api/admin-overview.md` ได้เฉพาะนักศึกษาที่บัญชีเปิดใช้งาน |
| `page`     | int    | 1–1000 (ค่าเริ่มต้น 1)                                                              |
| `limit`    | int    | 1–100 (ค่าเริ่มต้น 20)                                                              |

ตอบ 200 `{ items: AdminUserItem[], total, page, limit }` หรือ 400 `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues } }`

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

ตั้ง `failedAttempts=0`, `lockedUntil=null` ตอบ 200 `AdminUserItem` บัญชี role `admin` ได้ 403
audit `account_unlocked` detail `{ before: { failedAttempts, lockedUntil }, after: {...} }` (ไม่ได้ล็อกอยู่ไม่เขียน audit)
