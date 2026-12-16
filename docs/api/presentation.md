# API สรุปงานพรีเซ็น (PRE-1)

endpoint ทั้งหมดต้องล็อกอินเป็น `student` (`requireRole(event, 'student')`) role อื่นได้ 403
ข้อมูลผูกกับนักศึกษาที่ล็อกอินเสมอ (หา `students.id` จาก `user_id` ด้วย `getStudentIdForUser`)

## GET `/api/me/presentation`

ดึงบันทึกทั้งหมดของนักศึกษาที่ล็อกอิน แล้วสรุปด้วย `buildSummary()` ใน `server/services/presentation.ts`

ตอบ `200 PresentationSummary`

| field      | type                       | หมายเหตุ                                                  |
| ---------- | -------------------------- | --------------------------------------------------------- |
| totalHours | number                     | ชั่วโมงรวมของบันทึกทั้งหมด                                   |
| totalLogs  | number                     | จำนวนบันทึกทั้งหมด                                          |
| weeks      | `PresentationWeek[]`       | จัดกลุ่มรายสัปดาห์ตามเวลาไทย (เริ่มวันจันทร์) เรียงจากสัปดาห์แรก    |
| skills     | `PresentationSkill[]`      | รวมชั่วโมงต่อแท็ก เรียงจากชั่วโมงมากไปน้อย                      |
| highlights | `PresentationHighlight[]`  | บันทึกที่ `isHighlight = true` พร้อมรูปแนบ (`/api/attachments/:id`) |
| learnings  | `PresentationReflection[]` | รายการจากช่อง `learned` (ตัดช่องว่างแล้ว) เรียงตามวันที่         |
| problems   | `PresentationReflection[]` | รายการจากช่อง `problem` (ตัดช่องว่างแล้ว) เรียงตามวันที่         |

| status | เมื่อไร                         |
| ------ | ------------------------------ |
| 401    | ไม่ได้ล็อกอิน                     |
| 403    | ไม่ใช่ role student             |
| 404    | บัญชีนี้ยังไม่มีแถวใน `students`     |

## PUT `/api/logs/:date/highlight`

ติดดาวหรือเอาดาวออกจากบันทึกของตัวเอง (`log_entries.is_highlight`)
อนุญาตให้ติดดาวบันทึกที่ถูกล็อกแล้วได้ (ไม่แก้เนื้อหาบันทึก)

`:date` เป็น `YYYY-MM-DD` ตามเวลาไทย (`Asia/Bangkok`) ต้องเป็นวันที่มีจริงและไม่เกินวันนี้

body `{ isHighlight: boolean }` ตรวจด้วย `highlightSchema` ใน `shared/schemas/presentation.ts`

ตอบ `200 { workDate: string, isHighlight: boolean }`

| status | เมื่อไร                                            |
| ------ | ------------------------------------------------- |
| 400    | วันที่ผิด, วันในอนาคต หรือ body ไม่ผ่าน Zod (`data.issues`) |
| 401    | ไม่ได้ล็อกอิน                                        |
| 403    | ไม่ใช่ role student                                 |
| 404    | ยังไม่มีแถว `students` หรือยังไม่มีบันทึกของวันที่ระบุ      |
