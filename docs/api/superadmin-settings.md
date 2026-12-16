# API ค่าตั้งของระบบ (SYS-2)

สัญญา API ระหว่างหน้า `/superadmin/settings` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้

- Zod schema, ค่าเริ่มต้นและช่วงค่าอยู่ที่ `shared/schemas/settings.ts` ตรรกะอยู่ที่ `server/services/settings.ts`
- `/api/superadmin/*` เรียกได้เฉพาะ `superadmin` (`requireRole(event, 'superadmin')`) แอดมินธรรมดาได้ 403 ยังไม่ล็อกอินได้ 401
- PATCH ที่มี header `Sec-Fetch-Site` ไม่ใช่ `same-origin` ได้ 403
- ตาราง `system_settings` เก็บเฉพาะค่าที่เคยแก้ ค่าที่ไม่มีแถว หรือแถวที่ค่าไม่ผ่าน schema ใช้ค่าเริ่มต้นในโค้ด
- มีผลทันทีโดยไม่ต้องรีสตาร์ท: service อ่านค่าทุก request ผ่าน cache 5 วินาที และ PATCH ล้าง cache หลัง commit
  (ถ้ารันหลาย instance ค่าใหม่ถึง instance อื่นภายใน 5 วินาที)

## ค่าที่ตั้งได้

| คีย์ | ชนิด | ช่วง | ค่าเริ่มต้น | ใช้ที่ |
| --- | --- | --- | --- | --- |
| `logLockDays` | int | 1-60 | 7 | บันทึกเก่ากว่ากี่วันแก้ไม่ได้ (`PUT /api/logs/:date`, แนบไฟล์, `locked` ใน `LogEntry`) |
| `attachmentMaxMb` | int | 1-20 | 5 | ขนาดไฟล์แนบต่อไฟล์ (เกินได้ 413) |
| `attachmentTypes` | array | อย่างน้อย 1, ไม่ซ้ำ, จาก `image/png` `image/jpeg` `image/webp` `application/pdf` | ทั้ง 4 ชนิด | ชนิดที่ปิดได้ 415 (ยังตรวจ magic bytes เสมอ) |
| `passwordMinLength` | int | 8-64 | 8 | `POST /api/auth/change-password` (สั้นกว่าได้ 400) |
| `maxFailedAttempts` | int | 3-20 | 5 | ใส่รหัสผิดกี่ครั้งล็อกบัญชี (login และ change-password) |
| `lockMinutes` | int | 1-120 | 15 | เวลาล็อกบัญชี |
| `sessionMaxAgeHours` | int | 1-72 | 8 | อายุ session (ดูหมายเหตุ) |
| `facultyName` | string | ไม่เกิน 200 ตัว | `''` | ชื่อคณะบนเล่มรายงาน (RPT-2) |
| `departmentName` | string | ไม่เกิน 200 ตัว | `''` | ชื่อหน่วยงานบนเล่มรายงาน (RPT-2) |
| `maintenance` | `{ enabled: boolean, message: string }` | message ไม่เกิน 500 ตัว | `{ enabled: false, message: '' }` | โหมดปิดปรับปรุง (SYS-4) |

หมายเหตุ session: แถว `sessions` ใหม่ได้ `expires_at = now + sessionMaxAgeHours` และทุก request ตรวจ
`created_at` กับค่าปัจจุบันด้วย ลดค่าแล้ว session เก่าหมดอายุทันที เพิ่มค่าไม่ยืด session เดิม
cookie ของ nuxt-auth-utils ตั้งใน `nuxt.config.ts` ซึ่งอ่านฐานข้อมูลไม่ได้ จึงคงที่ 72 ชั่วโมง (ค่าสูงสุด) เป็นเพดาน
อายุจริงตัดสินที่ฐานข้อมูลเสมอ session หมดอายุแล้ว API ตอบ 401 และล้าง cookie

## GET /api/superadmin/settings

200

```ts
{
  settings: Settings, // ค่าปัจจุบัน (ค่าที่ไม่เคยแก้ = ค่าเริ่มต้น)
  defaults: Settings // ค่าเริ่มต้นในโค้ด
}
```

## PATCH /api/superadmin/settings

body: ส่งเฉพาะคีย์ที่จะแก้ อย่างน้อย 1 คีย์ (`settingsPatchSchema`)

```json
{ "logLockDays": 10, "attachmentTypes": ["image/png", "application/pdf"] }
```

- 200 คืนรูปแบบเดียวกับ GET (ค่าใหม่)
- 400 `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }` เมื่อค่าเกินช่วง คีย์ไม่รู้จัก หรือ body ว่าง
- เขียนทุกคีย์ใน transaction เดียว ค่าที่เท่าเดิมไม่เขียน
- audit `setting_updated` หนึ่งแถวต่อคีย์ที่เปลี่ยนจริง: `targetType: 'setting'`, `detail: { key, before, after }`

## GET /api/me/settings

ค่าที่หน้าเว็บของผู้ใช้ทุก role ต้องใช้แสดงผล เรียกได้ทุกคนที่ล็อกอิน (รวมผู้ที่ยังไม่เปลี่ยนรหัสครั้งแรก) ไม่มีค่าลับ
server ตรวจซ้ำเสมอ ค่าจาก endpoint นี้ใช้แค่แสดงผลและตรวจก่อนส่ง

```ts
{ logLockDays: number, attachmentMaxMb: number, attachmentTypes: string[], passwordMinLength: number }
```
