# API คอมเมนต์ในบันทึก (ADV-2)

อาจารย์คอมเมนต์ใต้บันทึกของนักศึกษาที่ดูแล นักศึกษาตอบกลับได้ คอมเมนต์ได้แม้บันทึกถูกล็อก (LOG-4 ล็อกแค่การแก้บันทึก)
ไม่มีแก้หรือลบคอมเมนต์ (ตาราง `comments` เป็นประวัติ FK แบบ restrict)

## ชนิดข้อมูล (`shared/schemas/comment.ts`)

`Comment`

| field      | type    | หมายเหตุ                                                 |
| ---------- | ------- | ------------------------------------------------------ |
| id         | string  | `comments.id`                                          |
| body       | string  | ข้อความล้วน หน้าเว็บแสดงแบบ text (ห้าม `v-html`)               |
| authorName | string  | ชื่อผู้เขียน                                                |
| authorRole | string  | `student` หรือ `advisor`                               |
| mine       | boolean | ผู้ที่ล็อกอินเป็นคนเขียน                                     |
| isNew      | boolean | ของอีกฝ่ายที่เขียนหลังจากผู้ดูเปิดเธรดครั้งก่อน                     |
| createdAt  | string  | ISO 8601                                               |

body ของ POST: `{ body: string }` ตัดช่องว่างหัวท้าย ต้องไม่ว่าง ยาวไม่เกิน 2000 ตัวอักษร (`commentBodySchema`)

## นักศึกษา

`requireRole(event, 'student')` ใช้บันทึกของนักศึกษาที่ล็อกอินเท่านั้น (`getStudentIdForUser` + `getLogId`)

- `GET /api/logs/:date/comments` → `200 { comments: Comment[] }` เก่าสุดก่อน
- `POST /api/logs/:date/comments` → `201 { comment: Comment }`

## อาจารย์

`requireRole(event, 'advisor')` แล้ว `getAdvisedLogId` เช็กว่า `students.advisor_id` = ตัวเองใน query เดียวกับที่หาบันทึก

- `GET /api/advisor/students/:id/logs/:date/comments` → `200 { comments: Comment[] }`
- `POST /api/advisor/students/:id/logs/:date/comments` → `201 { comment: Comment }`

ไม่ใช่นักศึกษาที่ดูแล นักศึกษาไม่มีอยู่ หรือไม่มีบันทึกวันนั้น ได้ 404 เหมือนกันทั้งหมด (ไม่บอกว่ามีอยู่)

## จุดแจ้งเตือน (`comment_reads`)

ตาราง `comment_reads` เก็บ `last_seen_at` ต่อ (ผู้ใช้, บันทึก) unique
คอมเมนต์ที่ยังไม่อ่าน = ของอีกฝ่าย (`author_id` ≠ ผู้ดู) ที่ `created_at > last_seen_at` หรือยังไม่เคยเปิดเธรด

GET ของเธรด = เปิดอ่านแล้ว: ส่ง `isNew` ตามค่าเดิม แล้วตั้ง `last_seen_at` เป็น `created_at` ของคอมเมนต์ล่าสุดที่ส่งกลับไป
(ไม่ใช้ `now()` เพื่อไม่ให้คอมเมนต์ที่เข้ามาระหว่างนั้นถูกนับว่าอ่านแล้ว) เทียบเวลาใน SQL เพราะ Postgres ละเอียดถึง µs

### endpoint นับคอมเมนต์ใหม่ (อ่านอย่างเดียว ไม่อัปเดต `last_seen_at`)

| endpoint                                       | ผู้เรียก                | ผลลัพธ์                                     |
| ---------------------------------------------- | -------------------- | ----------------------------------------- |
| `GET /api/me/comments-unread`                  | `student`            | `200 { dates: string[] }` วันที่ของบันทึกตัวเองที่มีคอมเมนต์ใหม่ |
| `GET /api/advisor/comments-unread`             | `advisor`            | `200 { studentIds: string[] }` เฉพาะนักศึกษาที่ `advisor_id` = ตัวเอง |
| `GET /api/advisor/students/:id/comments-unread` | `advisor`            | `200 { dates: string[] }` ไม่ใช่นักศึกษาที่ดูแลได้ 404 (`isAdvisedStudent`) |

หน้าปฏิทินนักศึกษา หน้ารวมอาจารย์ และหน้านักศึกษาของอาจารย์ใช้แสดงจุดแจ้งเตือน เปิดเธรดแล้วหน้าเว็บเอาจุดของวันนั้นออก

## POST กัน CSRF

POST ทั้งสองตัวรับเฉพาะ `Sec-Fetch-Site: same-origin` (หรือไม่มี header) แบบเดียวกับ `attachments.post.ts` นอกนั้นได้ 403

## status ที่เป็นไปได้

| status | เมื่อไร                                                               |
| ------ | ------------------------------------------------------------------- |
| 201    | POST สำเร็จ                                                          |
| 400    | `:id` ไม่ใช่ uuid, `:date` ผิดรูปแบบ/อยู่ในอนาคต หรือ body ไม่ผ่าน schema |
| 401    | ไม่ได้ล็อกอิน                                                           |
| 403    | role ไม่ตรง ยังไม่เปลี่ยนรหัสครั้งแรก หรือ POST ข้ามเว็บ                     |
| 404    | ไม่มีบันทึกวันนั้น ไม่ใช่นักศึกษาที่ดูแล หรือบัญชีนักศึกษายังไม่ผูกข้อมูล            |
