# API บริษัทที่ฝึกงาน (ADM-5)

- Zod schema และชนิดข้อมูลอยู่ที่ `shared/schemas/company.ts` ตรรกะอยู่ที่ `server/services/companies.ts`
- ทุก endpoint เรียกได้เฉพาะ `admin` (`requireRole(event, 'admin')`) role อื่นได้ 403 ยังไม่ล็อกอินได้ 401
- POST/PATCH ที่มี header `Sec-Fetch-Site` ไม่ใช่ `same-origin` ได้ 403
- **ไม่มี DELETE** (AC ไม่ได้ขอ และเล่มรายงานอ้างชื่อบริษัท)
- ชื่อบริษัทซ้ำไม่ได้แบบไม่สนตัวพิมพ์ (unique index `companies_name_unique` บน `lower(name)`, migration `0003`)
- การผูกนักศึกษากับบริษัททำผ่าน `PATCH /api/admin/users/:id` ด้วย `companyId` (ดู `docs/api/admin-users.md`)

ข้อผิดพลาดที่ใช้ร่วมกัน

| status | body                                                                   | เมื่อไร          |
| ------ | ---------------------------------------------------------------------- | --------------- |
| 400    | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }` | body ไม่ผ่าน Zod |
| 409    | `{ message: 'มีบริษัทชื่อนี้อยู่แล้ว' }`                                  | ชื่อซ้ำ           |

## GET `/api/admin/companies`

รายชื่อบริษัท เรียงตามชื่อ → `200 CompanyItem[]`

```ts
{ id: string, name: string, address: string | null, lat: number | null, lng: number | null, studentCount: number }
```

## POST `/api/admin/companies`

body (strict ฟิลด์อื่นได้ 400)

| ชื่อ      | ชนิด           | เงื่อนไข                               |
| --------- | -------------- | -------------------------------------- |
| `name`    | string         | 1–200 ตัว ตัดช่องว่าง                    |
| `address` | string \| null | ไม่เกิน 500 ตัว ว่างหรือ null = ไม่มี        |
| `lat`     | number \| null | -90 ถึง 90 ต้องมาคู่กับ `lng`              |
| `lng`     | number \| null | -180 ถึง 180 ต้องมาคู่กับ `lat`            |

ตอบ `201 { id, name, address, lat, lng }` เขียน audit `company_created` detail = ค่าที่บันทึก

## PATCH `/api/admin/companies/:id`

body เหมือน POST (ส่งค่าใหม่ทั้งชุด) `:id` ไม่ใช่ uuid หรือไม่พบได้ 404 `{ message: 'ไม่พบบริษัท' }`
ตอบ `200 { id, name, address, lat, lng }` เขียน audit `company_updated` detail `{ before, after }`
