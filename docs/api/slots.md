# API รอบพรีเซ็น (SLOT-1)

อาจารย์สร้างรอบ (รุ่น + วันเวลา) นักศึกษาเห็นรอบว่างของอาจารย์ที่ปรึกษาและรุ่นตัวเองแล้วกดจอง 1 รอบได้ 1 คน นักศึกษา 1 คนจองได้ 1 รอบ
ตาราง `presentation_slots` (ไม่มี migration ใหม่) ชนิดข้อมูลอยู่ที่ `shared/schemas/slot.ts`

`SlotItem`: `{ id, cohortId, startsAt (ISO 8601), studentName (null = ว่าง) }`

## อาจารย์ (`requireRole(event, 'advisor')`)

- `GET /api/advisor/slots` → `200 { slots: SlotItem[], cohorts: { id, name }[] }` รอบของตัวเองเรียงตามเวลา
  `cohorts` = รุ่นของนักศึกษาที่ `advisor_id` = ตัวเอง (รุ่นที่สร้างรอบได้)
- `POST /api/advisor/slots` body `{ cohortId, startsAt }` (`startsAt` ISO 8601 ต้องมี offset) → `201 SlotItem`
  เขียน audit `slot_created` ใน transaction เดียวกัน

| status | เมื่อ                                                 |
| ------ | --------------------------------------------------- |
| 400    | body ไม่ผ่าน Zod / เวลาไม่ใช่อนาคต / ไม่มีนักศึกษาที่ดูแลในรุ่นนั้น |
| 409    | อาจารย์คนนี้มีรอบเวลานี้แล้ว (`presentation_slots_advisor_id_starts_at_unique`) |

## นักศึกษา (`requireRole(event, 'student')`)

- `GET /api/me/slots` → `200 { mine: SlotItem | null, available: SlotItem[] }`
  `available` = `student_id IS NULL` + ยังไม่ถึงเวลา + `advisor_id`/`cohort_id` ตรงกับของนักศึกษา (ไม่มีอาจารย์ที่ปรึกษา = ว่างเปล่า)
- `POST /api/me/slots/:id/book` (ไม่มี body) → `200 SlotItem` เขียน audit `slot_booked`

กันจองชน: ใช้ `UPDATE presentation_slots SET student_id = :me WHERE id = :id AND student_id IS NULL AND advisor_id/cohort_id ตรงกับนักศึกษา AND starts_at > now()`
ครั้งเดียว (atomic) ผู้ที่มาทีหลังได้ 0 แถว จึงไม่ต้องล็อกแถวเพิ่ม

| status | เมื่อ                                                                |
| ------ | ------------------------------------------------------------------ |
| 404    | id ไม่ถูกต้อง / ไม่มีรอบ / รอบของอาจารย์หรือรุ่นอื่น / รอบที่ผ่านแล้ว / ไม่มีอาจารย์ที่ปรึกษา |
| 409    | `มีคนจองแล้ว` (รอบมีเจ้าของแล้ว) หรือ `คุณจองรอบไว้แล้ว` (`presentation_slots_student_id_unique`) |

POST ทั้งสองรับเฉพาะ `Sec-Fetch-Site: same-origin` (หรือไม่มี header) นอกนั้นได้ 403

ยังไม่มี: แก้/ลบรอบ และยกเลิกการจอง (AC ไม่ได้ขอ)

## หน้าเว็บ

- `/advisor/slots` ฟอร์มสร้างรอบ (เวลาไทย) + รายการรอบและผู้จอง
- `/student/slots` รายการรอบว่างพร้อมปุ่มจอง จองแล้วแสดงรอบที่จอง
