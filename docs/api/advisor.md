# API อาจารย์ติดตามนักศึกษา (ADV-1)

ทุก endpoint ใน `/api/advisor/*` ต้องล็อกอินเป็น `advisor` และเห็นเฉพาะนักศึกษาที่ `students.advisor_id` = ตัวเอง
นักศึกษาและแอดมินได้ 403 ทุก endpoint (เป็น API ของอาจารย์ แอดมินจะมี endpoint ของตัวเองใน epic ADM อย่าเปิดให้แอดมินที่นี่)

## GET `/api/advisor/students`

`requireRole(event, 'advisor')` ดึงรายชื่อใน query เดียว (JOIN `users`, `cohorts`, `log_entries` + GROUP BY ไม่ N+1)
คำนวณวันขาดด้วย `workdaysBetween` นิยามเดียวกับ `/api/me/summary` (LOG-3): วันทำงานตั้งแต่วันเริ่มรุ่นถึงวันนี้ (ไม่เกินวันจบรุ่น) ที่ไม่ใช่วันหยุด (SYS-3) และยังไม่มีบันทึก
เรียงวันขาดมากสุดก่อน เท่ากันเรียงตาม `studentCode`

`200 { students: AdvisorStudent[] }`

| field       | type           | หมายเหตุ                              |
| ----------- | -------------- | ----------------------------------- |
| id          | string         | `students.id`                       |
| name        | string         | ชื่อนักศึกษา                            |
| studentCode | string         | รหัสนักศึกษา                           |
| missingDays | number         | วันทำงานที่ยังไม่เขียน                    |
| workdays    | number         | วันทำงานทั้งหมดในช่วงที่นับ                |
| totalHours  | number         | ชั่วโมงสะสมทั้งหมด                      |
| lastLogDate | string \| null | `YYYY-MM-DD` ของบันทึกล่าสุด `null` = ยังไม่เคยเขียน |

## GET `/api/advisor/students/:id`

`requireRole(event, 'advisor')` แล้วดึงข้อมูลด้วย `getAdvisedStudentDetail` ซึ่งเช็กว่าเป็นนักศึกษาของอาจารย์คนนี้ใน query เดียวกัน `:id` = `students.id` (uuid)
`200 { student: { id, name, studentCode }, summary: LogSummary }` (`LogSummary` ดู `docs/api/logs.md`)

## GET `/api/advisor/students/:id/logs/:date`

guard เดียวกับข้างบน `:date` เป็น `YYYY-MM-DD` ไม่เกินวันนี้ (เวลาไทย) อ่านอย่างเดียว
`200 { entry: LogEntry | null }`

## status ที่เป็นไปได้

| status | เมื่อไร                                                     |
| ------ | --------------------------------------------------------- |
| 400    | `:id` ไม่ใช่ uuid หรือ `:date` ผิดรูปแบบ/อยู่ในอนาคต                |
| 401    | ไม่ได้ล็อกอิน                                                 |
| 403    | ไม่ใช่ role advisor, ยังไม่เปลี่ยนรหัสครั้งแรก หรือไม่ใช่อาจารย์ที่ดูแลนักศึกษาคนนี้ (รวมถึงไม่พบนักศึกษา) |
