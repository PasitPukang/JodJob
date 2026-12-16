# API วันหยุด (SYS-3)

สัญญา API ระหว่างหน้า `/superadmin/holidays` กับ server ห้ามเปลี่ยนรูปแบบโดยไม่แก้เอกสารนี้

- Zod schema และเพดานอยู่ที่ `shared/schemas/holiday.ts` ตรรกะอยู่ที่ `server/services/holidays.ts`
- เรียกได้เฉพาะ `superadmin` (`requireRole(event, 'superadmin')`) แอดมินธรรมดาได้ 403 ยังไม่ล็อกอินได้ 401
- POST/DELETE ที่มี header `Sec-Fetch-Site` ไม่ใช่ `same-origin` ได้ 403
- ตาราง `holidays` (migration `0006_holidays`): `date` (date, primary key), `name` varchar(200), `created_by`, `created_at`
- วันที่เป็น `YYYY-MM-DD` ปี ค.ศ. 2000-2100 และต้องมีอยู่จริง (`2027-02-29` ไม่ผ่าน)
- 400 จาก Zod รูปแบบเดียวกับ API อื่น: `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }`

## วันหยุดไม่นับเป็นวันขาด

วันขาด = วันจันทร์ถึงศุกร์ตั้งแต่วันเริ่มรุ่นถึงวันนี้ (ไม่เกินวันจบรุ่น) ที่ไม่อยู่ในตาราง `holidays` และไม่มีบันทึก
ใช้นิยามเดียวกันทุกที่ เพิ่มหรือลบวันหยุดมีผลทันที (ไม่มี cache)

| ที่ใช้ | โค้ด |
| --- | --- |
| ปฏิทินนักศึกษา `GET /api/me/summary` และหน้ารายละเอียดนักศึกษาของอาจารย์ | `getSummary` ใน `server/services/summary.ts` |
| รายชื่อนักศึกษาของอาจารย์ `GET /api/advisor/students` | `countMissing` ใน `server/services/advisor.ts` |
| ภาพรวมแอดมิน `GET /api/admin/overview` และตัวกรอง `group=missing_logs` ของ `GET /api/admin/users` | `missingDays` (SQL) ใน `server/services/overview.ts` |

ฝั่ง TypeScript ใช้ `workdaysBetween(start, end, holidays)` (`server/utils/workdays.ts`) โดยโหลดวันหยุดด้วย
`listHolidayDates(db, start, end)` query เดียวเฉพาะช่วงที่ใช้ ฝั่ง SQL ใช้ `not exists (select 1 from holidays ...)`
integration test `tests/integration/overview.test.ts` เทียบให้ว่าทั้งสามที่ได้ตัวเลขเดียวกัน

## GET /api/superadmin/holidays

query: `year` (ไม่บังคับ, 2000-2100) ไม่ส่ง = ทุกปี

200 เรียงตามวันที่

```ts
Array<{ date: string; name: string }>
```

## POST /api/superadmin/holidays

body (`holidayInputSchema`)

```json
{ "date": "2027-01-01", "name": "วันขึ้นปีใหม่" }
```

- 201 `{ date, name }`
- 400 วันที่ผิด ชื่อว่างหรือยาวเกิน 200 ตัว หรือมีคีย์อื่น
- 409 `มีวันหยุดวันนี้อยู่แล้ว` (ส่งพร้อมกันหลายครั้งก็ได้ 409 ไม่ใช่ 500)
- audit `holiday_created`: `targetType: 'holiday'`, `targetId: date`, `detail: { date, name }`

## DELETE /api/superadmin/holidays/:date

- 204 ลบแล้ว
- 400 `:date` ไม่ใช่วันที่
- 404 `ไม่พบวันหยุดนี้`
- audit `holiday_deleted`: `targetType: 'holiday'`, `targetId: date`, `detail: { date, name }` (ชื่อก่อนลบ)

## POST /api/superadmin/holidays/import

body: ข้อความ CSV ทั้งไฟล์ (หน้าเว็บอ่านไฟล์เป็นข้อความก่อนส่ง)

```json
{ "csv": "date,name\n2027-01-01,วันขึ้นปีใหม่\n2027-04-13,วันสงกรานต์\n" }
```

รูปแบบ CSV: UTF-8 (มี BOM ได้) หัวตาราง `date,name` ตามลำดับนี้ บรรทัดว่างข้ามได้ ชื่อที่มีจุลภาคใส่ในเครื่องหมายคำพูด
ไม่เกิน 400 แถว และ `csv` ไม่เกิน 100,000 ตัวอักษร

- 200 `{ inserted: number, skipped: number }`
- กติกาวันซ้ำ:
  - วันที่ซ้ำกันเองในไฟล์ = แถวผิด (ไม่รู้ว่าจะใช้ชื่อไหน)
  - วันที่มีในระบบแล้ว = ข้าม คงชื่อเดิม นับใน `skipped` (นำเข้าไฟล์เดิมซ้ำได้ ไม่เกิดอะไร)
- 400 `{ message: 'ไฟล์ไม่ถูกต้อง', data: { errors: [{ row, message }] } }` มีแถวผิดแม้แถวเดียว ไม่บันทึกเลย
  เลขแถวตามไฟล์ (แถว 1 = หัวตาราง) ใช้กับหัวตารางผิด ไฟล์ว่าง เกิน 400 แถว คอลัมน์ไม่ครบ วันที่ผิด ชื่อผิด และวันซ้ำในไฟล์
- 400 แบบ Zod (`data.issues`) เมื่อไม่มี `csv` ว่าง หรือยาวเกิน
- 413 ไม่มี Content-Length หรือ body เกินประมาณ 300 KB (ตัดก่อนอ่าน body)
- เขียนทุกแถวใน transaction เดียว audit `holidays_imported` หนึ่งแถว: `targetType: 'holiday'`,
  `detail: { inserted, skipped, dates }` (`dates` = วันที่เพิ่มใหม่) ไม่มีวันใหม่เลย = ไม่ลง audit
