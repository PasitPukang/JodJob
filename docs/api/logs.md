# API บันทึกรายวัน (LOG-1 ถึง LOG-4)

endpoint `/api/logs/*` ต้องล็อกอินเป็น `student` (`requireRole(event, 'student')`) role อื่นได้ 403
บันทึกผูกกับนักศึกษาที่ล็อกอินเสมอ (หา `students.id` จาก `user_id`) ไม่รับ id นักศึกษาจาก request

`:date` เป็น `YYYY-MM-DD` ตามเวลาไทย (`Asia/Bangkok`) ต้องเป็นวันที่มีจริงและไม่เกินวันนี้ ไม่งั้นได้ 400

## ชนิดข้อมูล (`LogEntry`)

| field     | type           | หมายเหตุ                     |
| --------- | -------------- | -------------------------- |
| workDate  | string         | `YYYY-MM-DD`               |
| hours     | number         | มากกว่า 0 ไม่เกิน 24          |
| did       | string         | ต้องกรอก ไม่เกิน 5000 ตัวอักษร |
| learned   | string \| null | ช่องว่างเก็บเป็น null          |
| problem   | string \| null | ช่องว่างเก็บเป็น null          |
| tags      | string[]       | ชื่อแท็ก เรียงตามตัวอักษร (LOG-2) |
| attachments | Attachment[] | `{ id, mime, sizeBytes, createdAt }` (LOG-2) |
| locked    | boolean        | แก้ไม่ได้แล้ว (LOG-4)          |
| updatedAt | string         | ISO 8601                   |

## GET `/api/logs/:date`

`200 { entry: LogEntry | null }` (`null` = ยังไม่ได้เขียนวันนั้น)

## PUT `/api/logs/:date`

body `{ did, learned?, problem?, hours, tags? }` ตรวจด้วย `logEntrySchema` ใน `shared/schemas/log.ts`
สร้างหรือแก้บันทึกของวันนั้น (upsert ตาม unique `student_id, work_date`) ตอบ `200 { entry: LogEntry }`
`tags` แทนที่แท็กเดิมทั้งชุด (ไม่ส่ง = ไม่มีแท็ก) ไม่เกิน 10 แท็ก ชื่อละไม่เกิน 50 ตัวอักษร ชื่อที่ยังไม่มีสร้างใหม่ในตาราง `tags`

| status | เมื่อไร                                           |
| ------ | ------------------------------------------------ |
| 400    | วันที่ผิด, วันในอนาคต หรือ body ไม่ผ่าน Zod (`data.issues`) |
| 401    | ไม่ได้ล็อกอิน                                       |
| 403    | ไม่ใช่ role student หรือบันทึกถูกล็อก (LOG-4)         |
| 404    | บัญชีนี้ยังไม่มีแถวใน `students`                       |

## GET `/api/tags?q=` (LOG-2)

ล็อกอินแล้วทุก role ตอบ `200 { tags: string[] }` แท็กที่ขึ้นต้นด้วย `q` (ไม่สนตัวพิมพ์เล็กใหญ่) ไม่เกิน 10 รายการ เฉพาะแท็กที่ยังมีบันทึกใช้อยู่

## POST `/api/logs/:date/attachments` (LOG-2)

multipart field `file` 1 ไฟล์ ต้องบันทึกของวันนั้นก่อน ตอบ `201 { attachment: Attachment }`
ระบบตรวจชนิดจาก magic bytes (PNG, JPEG, WebP, PDF) ไม่เชื่อนามสกุลหรือ Content-Type และตั้งชื่อไฟล์ใหม่เป็น uuid ในโฟลเดอร์ `NUXT_UPLOAD_DIR` (ค่าเริ่มต้น `./uploads`)

| status | เมื่อไร                                    |
| ------ | ----------------------------------------- |
| 400    | วันที่ผิด หรือไม่ได้ส่งไฟล์                     |
| 404    | ยังไม่มีบันทึกของวันนั้น หรือยังไม่มีแถว `students` |
| 403    | บันทึกถูกล็อก (LOG-4)                         |
| 409    | แนบครบ 10 ไฟล์ต่อบันทึกแล้ว                  |
| 403    | request ข้ามเว็บ (`Sec-Fetch-Site` ไม่ใช่ `same-origin`) |
| 413    | ไฟล์เกิน `attachmentMaxMb` (ค่าเริ่มต้น 5 MB ดู [superadmin-settings.md](superadmin-settings.md)) (ไม่มี Content-Length ก็ได้ 413) หรือไฟล์รวมของนักศึกษาเกิน 200 MB |
| 415    | ไม่ใช่รูปหรือ PDF หรือชนิดที่ปิดไว้ใน `attachmentTypes` |

## GET `/api/attachments/:id` (LOG-2)

ส่งไฟล์เป็น `Content-Disposition: attachment` พร้อม `X-Content-Type-Options: nosniff`
เช็กสิทธิ์ด้วย `requireStudentAccess` ของนักศึกษาเจ้าของบันทึก (นักศึกษาเจ้าของ อาจารย์ที่ปรึกษา แอดมิน)
ไม่มีไฟล์หรือไม่มีสิทธิ์ได้ 403 เหมือนกัน

## GET `/api/me/summary` (LOG-3)

ล็อกอินเป็น `student` ตอบ `200 LogSummary` ของนักศึกษาที่ล็อกอิน ไม่มีแถว `students` ได้ 404

| field      | type                       | หมายเหตุ                                          |
| ---------- | -------------------------- | ------------------------------------------------- |
| startDate  | string                     | วันเริ่มรุ่น (`cohorts.start_date`)                    |
| endDate    | string                     | วันนี้ตามเวลาไทย แต่ไม่เกินวันจบรุ่น                     |
| totalHours | number                     | `SUM(hours)` ของบันทึกทั้งหมด                         |
| workdays   | number                     | จำนวนวันจันทร์–ศุกร์ในช่วง (ยังไม่ตัดวันหยุดนักขัตฤกษ์)     |
| logged     | `{ date, hours }[]`        | บันทึกทุกวัน เรียงตามวันที่                             |
| missing    | string[]                   | วันทำงานในช่วงที่ยังไม่มีบันทึก (หน้าปฏิทินแสดงสีแดง)       |

## การล็อกบันทึก (LOG-4)

`isLocked(workDate, lockedAt)` ใน `shared/schemas/log.ts` ใช้ร่วมกันทั้งหน้าเว็บและ API
บันทึกล็อกเมื่อ `work_date` เก่ากว่าวันนี้ (เวลาไทย) เกิน `logLockDays` วัน (ค่าตั้ง ค่าเริ่มต้น 7) หรือ `locked_at` ไม่ว่าง (เช่นเล่มอนุมัติแล้วใน RPT-3)
PUT และอัปโหลดไฟล์แนบของบันทึกที่ล็อกได้ `403 { message: 'บันทึกถูกล็อก แก้ไขไม่ได้' }`
