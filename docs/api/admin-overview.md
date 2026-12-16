# API ภาพรวมรุ่นของแอดมิน (ADM-6)

- Zod schema และชนิดข้อมูลอยู่ที่ `shared/schemas/overview.ts` ตรรกะอยู่ที่ `server/services/overview.ts`
- เรียกได้เฉพาะ `admin` (`requireRole(event, 'admin')`) role อื่นได้ 403 ยังไม่ล็อกอินได้ 401
- นับเฉพาะนักศึกษาในรุ่นที่บัญชีเปิดใช้งาน (บัญชีที่ปิดแล้วไม่ต้องติดตาม แบบเดียวกับ ADV-1)
- ทุกกลุ่มนับใน query เดียว (`count(*) filter`) และใช้เงื่อนไขชุดเดียวกับตัวกรอง `group` ของ `GET /api/admin/users` ตัวเลขกับรายชื่อจึงตรงกัน

## GET `/api/admin/overview?cohortId=<uuid>`

ตอบ 200

```ts
{
  cohort: { id: string, name: string, startDate: string, endDate: string },
  students: number,
  groups: Record<OverviewGroup, number>
}
```

| กลุ่ม (`OverviewGroup`) | ความหมาย |
| --- | --- |
| `no_advisor` | ยังไม่มีอาจารย์ที่ปรึกษา |
| `no_company` | ยังไม่ผูกบริษัท |
| `missing_logs` | วันขาดสะสม > 3 วันทำงาน (จันทร์ถึงศุกร์ตั้งแต่วันเริ่มรุ่นถึงวันนี้ตามเวลาไทย ไม่เกินวันจบรุ่น ที่ไม่มีบันทึก นิยามเดียวกับ `countMissing` ของ ADV-1 ไม่นับวันหยุดในตาราง `holidays` ดู [superadmin-holidays.md](superadmin-holidays.md)) |
| `report_none` | ยังไม่มีเล่ม |
| `report_draft` `report_submitted` `report_revise` `report_approved` | สถานะของเล่มฉบับล่าสุด (version มากสุด) |

ข้อผิดพลาด

| status | body | เมื่อไร |
| --- | --- | --- |
| 400 | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues } }` | ไม่ส่ง `cohortId` หรือไม่ใช่ uuid |
| 404 | `{ message: 'ไม่พบรุ่นนี้' }` | ไม่มีรุ่นนี้ |

หน้า `/admin` ลิงก์แต่ละตัวเลขไปที่ `/admin/users?cohortId=<id>&group=<กลุ่ม>` (จำนวนนักศึกษาไปที่ `role=student`)
