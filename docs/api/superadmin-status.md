# API สถานะระบบและโหมดปิดปรับปรุง (SYS-4)

- ชนิดข้อมูลอยู่ที่ `shared/schemas/system-status.ts` ตรรกะอยู่ที่ `server/services/maintenance.ts`
- ค่า `maintenance` เก็บใน `system_settings` ผ่าน `server/services/settings.ts` (schema `SETTING_SCHEMAS.maintenance`)
- หน้าเว็บ `/superadmin/status` (เฉพาะซูเปอร์แอดมิน ลิงก์จากหน้า `/admin`)

## GET `/api/superadmin/status`

เฉพาะ `superadmin` (role อื่นได้ 403 ยังไม่ล็อกอินได้ 401) ตอบ 200 พร้อม `cache-control: no-store`

```ts
{
  db: { latencyMs: number, version: string | null }, // เวลา select 1 และ show server_version
  app: { version: string, commit: string | null },   // version จาก package.json, commit จาก env BUILD_COMMIT (ไม่ตั้ง = null)
  attachments: { count: number, totalBytes: number }, // นับและรวม attachments.size_bytes ในฐานข้อมูล
  maintenance: { enabled: boolean, message: string }
}
```

ไม่วัดขนาดโฟลเดอร์บนดิสก์ (ต้องเดินทั้งโฟลเดอร์ ช้าเมื่อไฟล์เยอะ) ใช้ผลรวมจากฐานข้อมูลแทน

## PUT `/api/superadmin/maintenance`

เฉพาะ `superadmin` และต้องเป็น request จากเว็บเดียวกัน (`sec-fetch-site` อื่นได้ 403)

body: `{ enabled: boolean, message: string }` (message ตัดช่องว่างหัวท้าย ไม่เกิน 500 ตัว คีย์อื่นได้ 400)

ตอบ 200 เป็นค่าที่บันทึก ถ้าค่าเปลี่ยนจะลง audit `setting_updated` (`targetType: 'setting'`, `detail: { key: 'maintenance', before, after }`) ค่าเดิมซ้ำไม่ลง audit

| status | body | เมื่อไร |
| --- | --- | --- |
| 400 | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues } }` | body ไม่ตรง schema |
| 403 | `{ message: 'ไม่มีสิทธิ์เข้าถึง' }` | ไม่ใช่ซูเปอร์แอดมิน หรือข้ามเว็บ |

## GET `/api/maintenance`

สาธารณะ ตอบ `{ enabled, message }` ให้หน้าเว็บตัดสินว่าจะแสดงหน้าแจ้งหรือไม่ (ข้อความเป็นสิ่งที่ทุกคนเห็นอยู่แล้ว)

## โหมดปิดปรับปรุง (`server/middleware/maintenance.ts`)

เมื่อ `maintenance.enabled` เป็น true ทุก request ที่ path มี segment `api` ได้ 503

```ts
{ statusCode: 503, message: string, data: { maintenance: true } } // header Retry-After: 300
```

ยกเว้น

- ผู้ใช้ที่ล็อกอินเป็น `superadmin` (ตรวจ session ในฐานข้อมูลด้วย `getCurrentUser`)
- allow-list ตรงตัว: `/api/auth/login` `/api/auth/logout` `/api/auth/me` `/api/_auth/session` `/api/health` `/api/maintenance` และไอคอน `/api/_nuxt_icon/<ชื่อ>.json`
- หน้าเว็บและไฟล์ static (`/_nuxt/...`) ผ่านเสมอ ฝั่ง client (`app/middleware/maintenance.global.ts`) อ่าน `/api/maintenance` ทุกครั้งที่เปลี่ยนหน้า แล้วแสดงหน้าแจ้ง (`app/error.vue`) ให้ทุกคนที่ไม่ใช่ซูเปอร์แอดมิน ยกเว้นหน้า `/login` ซูเปอร์แอดมินเห็นแถบเตือนด้านบนแทน

ค่าอ่านจาก cache 5 วินาทีของ `getSettings` (หลาย instance เห็นค่าใหม่ช้าสุด 5 วินาที) ถ้าอ่านค่าไม่ได้ (ฐานข้อมูลล่ม) จะปล่อยผ่าน เพราะโหมดนี้ไม่ใช่ด่านสิทธิ์ ด่านจริงคือ `requireRole`
