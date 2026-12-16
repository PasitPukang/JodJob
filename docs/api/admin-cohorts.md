# API รุ่นและจับคู่อาจารย์ (ADM-2)

ทุก endpoint ต้องล็อกอินเป็น `admin` (`requireRole(event, 'admin')`) role อื่นได้ 403
endpoint ที่เขียนข้อมูล (POST, PATCH) รับเฉพาะคำขอจากหน้าเว็บเดียวกัน (`Sec-Fetch-Site` ต้องเป็น `same-origin` หรือไม่มี header) ไม่งั้นได้ 403
Zod schema และชนิดข้อมูลอยู่ที่ `shared/schemas/cohort.ts` **ไม่มี DELETE รุ่น** เพราะ `students.cohort_id` เป็น restrict

ข้อผิดพลาดที่ใช้ร่วมกัน

| status | body                                                                    | เมื่อไร                          |
| ------ | ----------------------------------------------------------------------- | -------------------------------- |
| 400    | `{ message: 'ข้อมูลไม่ถูกต้อง', data: { issues: [{ path, message }] } }`  | body ไม่ผ่าน Zod                 |
| 401    | `{ message: 'กรุณาเข้าสู่ระบบ' }`                                         | ยังไม่ล็อกอิน                      |
| 403    | `{ message: 'ไม่มีสิทธิ์เข้าถึง' }`                                       | ไม่ใช่แอดมิน / ยังไม่เปลี่ยนรหัสครั้งแรก / `Sec-Fetch-Site` ไม่ใช่ same-origin |

## GET `/api/admin/cohorts`

รายการรุ่น เรียงวันเริ่มใหม่สุดก่อน → `200 CohortItem[]`

```ts
{ id: string, name: string, startDate: string /* YYYY-MM-DD */, endDate: string, studentCount: number }
```

## POST `/api/admin/cohorts`

สร้างรุ่น body `{ name, startDate, endDate }` (`name` 1–100 ตัว ตัดช่องว่าง, วันที่ `YYYY-MM-DD`, **วันจบต้องไม่ก่อนวันเริ่ม**)

| status | body                                      | เมื่อไร                     |
| ------ | ----------------------------------------- | --------------------------- |
| 201    | `{ id, name, startDate, endDate }`        | สำเร็จ                       |
| 409    | `{ message: 'มีรุ่นชื่อนี้อยู่แล้ว' }`        | ชื่อรุ่นซ้ำ                    |

audit `cohort_created`: `target_type = cohort`, `target_id` = id รุ่น, `detail = { name, startDate, endDate }`

## PATCH `/api/admin/cohorts/:id`

แก้รุ่น body เหมือน POST (ส่งค่าใหม่ทั้งชุด)

| status | body                                      | เมื่อไร                     |
| ------ | ----------------------------------------- | --------------------------- |
| 200    | `{ id, name, startDate, endDate }`        | สำเร็จ                       |
| 404    | `{ message: 'ไม่พบรุ่น' }`                  | id ไม่ใช่ uuid หรือไม่มีรุ่นนี้   |
| 409    | `{ message: 'มีรุ่นชื่อนี้อยู่แล้ว' }`        | ชื่อซ้ำกับรุ่นอื่น              |

audit `cohort_updated`: `detail = { before: { name, startDate, endDate }, after: { name, startDate, endDate } }`

## GET `/api/admin/cohorts/:id/students`

นักศึกษาในรุ่น เรียงตามรหัสนักศึกษา → `200 CohortStudent[]` (404 ถ้า id ไม่ใช่ uuid)

```ts
{ id: string /* students.id */, studentCode: string, name: string, advisorId: string | null, advisorName: string | null }
```

## GET `/api/admin/cohorts/advisors`

อาจารย์ที่ `role = advisor` และ `is_active = true` เรียงตามชื่อ → `200 AdvisorOption[]` `{ id, name, email }` (`id` = `users.id`)

## POST `/api/admin/assign-advisor`

จับคู่นักศึกษาหลายคนกับอาจารย์ 1 คน (ใช้เปลี่ยนอาจารย์ด้วย) body:

```ts
{ studentIds: string[] /* students.id, 1–100 คน ไม่ซ้ำ */, advisorId: string /* users.id */ }
```

ตรวจและบันทึกใน transaction เดียว: ล็อกแถวอาจารย์ (`FOR SHARE`) แล้วเช็กว่า `role = advisor` และ `is_active`, ล็อกนักศึกษา (`FOR UPDATE`) แล้วเช็กว่าพบครบทุกคน ผิดที่ใดที่หนึ่ง = ไม่บันทึกอะไรเลย

| status | body                                              | เมื่อไร                                      |
| ------ | ------------------------------------------------- | -------------------------------------------- |
| 200    | `{ changed: number, unchanged: number }`          | สำเร็จ `unchanged` = มีอาจารย์คนนี้อยู่แล้ว (ข้าม ไม่เขียน audit) |
| 422    | `{ message: 'ต้องเลือกอาจารย์ที่ยังใช้งานอยู่เท่านั้น' }` | ไม่พบผู้ใช้ ไม่ใช่ role advisor หรือปิดใช้งาน     |
| 422    | `{ message: 'ไม่พบนักศึกษาบางคนที่เลือก ...' }`       | มี id นักศึกษาที่ไม่มีในระบบ                       |

audit `advisor_changed` หนึ่งแถวต่อนักศึกษาที่อาจารย์เปลี่ยนจริง:
`actor_id` = แอดมิน, `target_type = student`, `target_id` = `students.id`,
`detail = { studentCode, fromAdvisorId: string | null, toAdvisorId: string }` (`null` = ยังไม่เคยมีอาจารย์)
