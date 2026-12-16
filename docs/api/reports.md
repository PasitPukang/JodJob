# API รูปเล่มฉบับร่าง (RPT-1)

endpoint ทั้งหมดต้องล็อกอินเป็น `student` (`requireRole(event, 'student')`) และผูกกับนักศึกษาที่ล็อกอินเสมอ
(หา `students.id` จาก `user_id` ด้วย `getStudentIdForUser` ไม่รับ `studentId` จาก client)
ตาราง `reports` (ไม่มี migration ใหม่) ชนิดข้อมูลอยู่ที่ `shared/schemas/report.ts` ส่วนประกอบเล่มอยู่ที่ `buildReport()` ใน `server/services/reports.ts`

DB เก็บแค่ `status`, `acknowledgement`, `conclusion`, `version` เนื้อหาเล่ม (ปก งานรายสัปดาห์ สกิล ภาคผนวก)
คำนวณจากข้อมูลล่าสุดทุกครั้งที่อ่านด้วย `buildSummary()` ของ PRE-1 จึง preview ตรงกับบันทึกปัจจุบันเสมอ
ภาคผนวก = บันทึกที่ติดดาว (`is_highlight`) พร้อมรูป ชื่อคณะ/หน่วยงานบนปกมาจาก settings `facultyName` / `departmentName`
ส่งออก .docx/PDF ดูหัวข้อ "Export (RPT-2)" ด้านล่าง

## กติกา version

- มี "ฉบับล่าสุด" = `version` สูงสุดของนักศึกษา API ทำงานกับฉบับนี้เท่านั้น
- POST: ยังไม่มีเล่มเลย = สร้าง version 1 ถ้าฉบับล่าสุดเป็น `draft`/`revise` คืนฉบับนั้น ถ้าเป็น `submitted`/`approved` ตอบ 409 (นักศึกษาสร้างใหม่เองไม่ได้ ต้องรออาจารย์ส่งกลับเป็น `revise` ซึ่งเป็นงาน RPT-3)
- PUT: แก้แถวเดิม (ไม่เพิ่ม version) เฉพาะ `draft`/`revise` ส่วน `submitted`/`approved` แก้ไม่ได้ (409)
- กันกดซ้ำ: ล็อกแถว `students` ของตัวเอง (`FOR UPDATE`) ก่อนสร้าง และมี `unique(student_id, version)` (`reports_student_id_version_unique`) เป็นด่านสุดท้าย

## `ReportBook`

`{ id, version, status, editable, updatedAt, acknowledgement, conclusion, cover, totalHours, totalLogs, weeks, skills, appendix }`

- `cover`: `{ studentName, studentCode, position, cohortName, startDate, endDate, facultyName, departmentName, advisorName, company: { name, address } | null }`
- `weeks` / `skills`: ชนิดเดียวกับ `PresentationWeek` / `PresentationSkill` ใน [presentation.md](presentation.md)
- `appendix`: `PresentationHighlight[]` (งานเด่นพร้อม `images`)
- `acknowledgement` / `conclusion` เป็น `""` เมื่อยังไม่กรอก

## GET `/api/me/report`

ตอบ `200 { report: ReportBook | null }` (`null` = ยังไม่เคยสร้างเล่ม)

## POST `/api/me/report`

สร้างเล่มฉบับร่าง (ไม่มี body) เขียน audit `report_created` ใน transaction เดียวกัน
ตอบ `201 { report }` เมื่อสร้างแถวใหม่ หรือ `200 { report }` เมื่อมีฉบับร่างที่แก้ได้อยู่แล้ว

## PUT `/api/me/report`

body (`z.strictObject` ตรวจด้วย `reportUpdateSchema`) ส่งอย่างน้อย 1 ช่อง ข้อความถูก trim ยาวไม่เกิน 5000 ตัวอักษร ส่ง `""` เพื่อล้างค่า

```json
{ "acknowledgement": "ขอบคุณ ...", "conclusion": "สรุป ..." }
```

ตอบ `200 { report }` เขียน audit `report_updated` (detail: `version`, `fields`) ใน transaction เดียวกัน

## สถานะ error

| status | เมื่อไร                                                        |
| ------ | ------------------------------------------------------------- |
| 400    | body ไม่ผ่าน Zod (`data.issues`) รวมถึงมี field แปลก เช่น `studentId`   |
| 401    | ไม่ได้ล็อกอิน                                                    |
| 403    | ไม่ใช่ role student หรือ origin ไม่ตรง (POST/PUT)                   |
| 404    | ยังไม่มีแถว `students` / PUT ตอนยังไม่ได้สร้างเล่ม                     |
| 409    | PUT หรือ POST เมื่อฉบับล่าสุดเป็น `submitted` หรือ `approved`         |

## Export (RPT-2)

`GET /api/me/report/export.docx` และ `GET /api/me/report/export.pdf` ต้องเป็น `student` ส่งออกเฉพาะฉบับล่าสุดของตัวเอง
(`studentId` จาก session ไม่รับ id จาก client) ใช้ `ReportBook` ตัวเดียวกับ preview (`getReport()`)

- `.docx`: `buildReportDocx()` ใน `server/services/report-docx.ts` ค่าของแม่แบบ (ฟอนต์ TH Sarabun New, ขนาด 16/18/20pt, ระยะขอบ บน/ซ้าย 1.5 นิ้ว ล่าง/ขวา 1 นิ้ว, หัวข้อ) อยู่ที่ `REPORT_DOCX_TEMPLATE` ที่เดียว
  ลำดับ: ปก (คณะ/ภาควิชาจาก settings, ชื่อ+รหัส, ตำแหน่ง, บริษัท+ที่อยู่, อาจารย์ที่ปรึกษา, รุ่นและช่วงวันที่ พ.ศ.) → กิตติกรรมประกาศ → งานรายสัปดาห์ (หัวข้อต่อสัปดาห์พร้อมชั่วโมงรวม, bullet ต่อบันทึก) → ตารางทักษะ → บทสรุป → ภาคผนวก
  หน้าปกไม่มีเลขหน้า หน้าอื่นมีเลขหน้ามุมขวาล่าง ข้อความผู้ใช้ใส่เป็น text run ธรรมดาและตัดอักขระที่ XML 1.0 ไม่รับออก
- `.pdf`: แปลง `.docx` ตัวเดียวกันด้วย LibreOffice (`server/services/report-pdf.ts`) ผ่าน `execFile` (ไม่ใช้ shell) ในโฟลเดอร์ชั่วคราวใหม่ต่อคำขอ
  พร้อม profile แยก (`-env:UserInstallation`) timeout 60 วินาทีแล้ว kill, ไฟล์ออกไม่เกิน 50 MB, ลบโฟลเดอร์ทิ้งเสมอ
  คำสั่งมาจาก `NUXT_SOFFICE_PATH` (ค่าเริ่มต้น `soffice`)
- จำกัดงาน PDF ในหน่วยความจำของ process: คนละ 1 งานพร้อมกัน ทั้ง process ไม่เกิน 2 งาน (ถ้ารันหลาย instance ต้องย้ายไปใช้ lock กลาง)
- header: `Content-Type` ตามชนิดไฟล์, `Content-Disposition: attachment; filename="report-<รหัสนักศึกษา>-v<version>.<ext>"`
  (ชื่อไฟล์เป็น ASCII ล้วน ตัดอักขระอื่นทิ้ง), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`
- audit `report_exported` (detail: `format`, `version`) 1 แถวต่อการ export ที่สำเร็จ
- ข้อจำกัด: ภาคผนวกเป็นข้อความ (วันที่ + งาน) ยังไม่ใส่รูป ใส่รูปเป็นงานต่อ

| status | เมื่อไร                                                                 |
| ------ | ---------------------------------------------------------------------- |
| 200    | ได้ไฟล์                                                                   |
| 404    | ยังไม่มีแถว `students` หรือยังไม่ได้สร้างเล่ม                                     |
| 429    | PDF: คนนี้กำลังแปลงอยู่แล้ว (`Retry-After: 10`)                              |
| 503    | PDF: ไม่มี LibreOffice ("ระบบแปลง PDF ยังไม่พร้อมใช้งาน") หรือคิวทั้งระบบเต็ม |
| 504    | PDF: แปลงเกิน 60 วินาที                                                   |
| 500    | PDF: LibreOffice แปลงไม่สำเร็จหรือไฟล์ใหญ่เกิน                                |
