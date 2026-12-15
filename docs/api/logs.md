# API บันทึกรายวัน (LOG-1)

ทุก endpoint ต้องล็อกอินเป็น `student` (`requireRole(event, 'student')`) role อื่นได้ 403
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
| updatedAt | string         | ISO 8601                   |

## GET `/api/logs/:date`

`200 { entry: LogEntry | null }` (`null` = ยังไม่ได้เขียนวันนั้น)

## PUT `/api/logs/:date`

body `{ did, learned?, problem?, hours }` ตรวจด้วย `logEntrySchema` ใน `shared/schemas/log.ts`
สร้างหรือแก้บันทึกของวันนั้น (upsert ตาม unique `student_id, work_date`) ตอบ `200 { entry: LogEntry }`

| status | เมื่อไร                                           |
| ------ | ------------------------------------------------ |
| 400    | วันที่ผิด, วันในอนาคต หรือ body ไม่ผ่าน Zod (`data.issues`) |
| 401    | ไม่ได้ล็อกอิน                                       |
| 403    | ไม่ใช่ role student                                |
| 404    | บัญชีนี้ยังไม่มีแถวใน `students`                       |
