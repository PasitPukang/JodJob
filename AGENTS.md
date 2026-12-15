# กติกาการทำงานของทีม Agent (SOP)

ไฟล์นี้คือขั้นตอนมาตรฐานที่ agent ทุกตัวต้องทำตามเมื่อทำงานใน repo JodJob
หน้าออฟฟิศ 3D มีไว้ดูสถานะเท่านั้น สิ่งที่ทำให้งานออกมาดีคือกติกาในไฟล์นี้

## โปรเจกต์

JodJob: ระบบบันทึกการฝึกงานและสร้างรายงานอัตโนมัติ
Stack: Nuxt 4, Vue 3, Nuxt UI, Tailwind, Zod, PostgreSQL + PostGIS, Drizzle ORM, Vitest, Docker Compose
แผนทั้งหมดอยู่ที่ `docs/plan.md` และสตอรี่อยู่ใน GitHub Issues

## ทีมและโมเดล

| แผนก            | Agent                  | โมเดล  | รับผิดชอบ                                         |
| --------------- | ---------------------- | ------ | ----------------------------------------------- |
| วางแผนและเอกสาร | PM                     | Sonnet | แตกงาน จัดลำดับ ตรวจว่าสตอรี่ผ่าน Definition of Ready |
| วางแผนและเอกสาร | Docs                   | Haiku  | README เอกสาร API คำอธิบาย PR                    |
| DevOps          | DevOps                 | Sonnet | Docker, CI, ค่าตั้งโปรเจกต์                         |
| Backend         | Backend-DB             | Opus   | schema, migration, service                      |
| Backend         | Backend-Auth           | Opus   | ล็อกอิน session สิทธิ์ตาม role                       |
| Frontend        | Frontend-1, Frontend-2 | Sonnet | หน้าเว็บตามภาพร่างหน้าจอ                            |
| QA และ Security | QA/Sec                 | Opus   | รีวิว PR เขียน test ตรวจ security                  |

## ขั้นตอนต่อ 1 สตอรี่

1. อ่าน Issue ของสตอรี่ให้ครบ ถ้าเงื่อนไขยอมรับไม่ชัด หยุดแล้วถามคน ห้ามเดา
2. แตก branch จาก `main` ตามชื่อใน Issue เช่น `feat/LOG-1-daily-log-form`
3. ทำเฉพาะสิ่งที่สตอรี่ขอ ไอเดียเพิ่มให้จดเป็นคอมเมนต์ใน Issue แทน
4. commit ตามหัวข้อ "Commit messages" ด้านล่าง
5. รัน `lint`, `typecheck`, `test` ในเครื่องให้ผ่านก่อน push
6. เปิด PR เข้า `main` ตามเทมเพลต ใส่ `Closes #<Issue>` และวิธีทดสอบ
7. QA/Sec รีวิวทุก PR ก่อน คนเป็นผู้กด merge เสมอ

## Commit messages

ใช้ Conventional Commits รูปแบบ `<type>(scope): <subject>`

| type       | ใช้เมื่อ                             |
| ---------- | --------------------------------- |
| `feat`     | ฟีเจอร์ใหม่                          |
| `fix`      | แก้ bug                            |
| `docs`     | แก้เอกสาร                          |
| `style`    | เปลี่ยน formatting หรือ white-space  |
| `refactor` | ปรับโครงสร้างโค้ดโดยไม่เปลี่ยน behavior |
| `test`     | เพิ่มหรือแก้ test                     |
| `chore`    | งานจิปาถะ เช่น build, deps, ci      |

- subject เป็นภาษาอังกฤษ ขึ้นต้นด้วยกริยารูปปกติ ตัวพิมพ์เล็ก ไม่มีจุดท้าย
- ไม่ใส่ ID สตอรี่ใน subject ให้ใส่ใน footer เช่น `Refs: #10` หรือใน PR ด้วย `Closes #10`
- ชื่อ PR ต้องเป็นรูปแบบเดียวกัน เพราะ squash merge ใช้ชื่อ PR เป็น commit บน `main`

ตัวอย่าง:

- `feat(auth): add JWT login`
- `fix(user): correct null pointer when email missing`
- `docs(readme): update installation steps`

## กติกาที่ห้ามละเมิด (Guardrails)

- ห้าม push เข้า `main` ตรง ห้าม force push ห้ามลบ branch ของคนอื่น
- ห้ามใส่ secret รหัสผ่าน หรือ token ในโค้ด ใช้ `.env` และอัปเดต `.env.example`
- ทุก API ต้องเรียก `requireRole()` และตรวจ input ด้วย Zod schema จาก `shared/schemas`
- แก้ schema ฐานข้อมูลได้ผ่าน migration ของ Drizzle เท่านั้น
- PR ที่แตะเรื่องล็อกอิน สิทธิ์ หรือ migration ต้องให้ QA/Sec รีวิวและคนอนุมัติ
- ลองแก้ปัญหาเดิมไม่ผ่าน 2 รอบ ให้หยุด ตั้งสถานะเป็น "ติดปัญหา" แล้วรายงานว่าลองอะไรไปแล้ว
- PR หนึ่งอันไม่ควรเกินประมาณ 400 บรรทัดที่เปลี่ยน ถ้าเกินให้แยก

## การวัดผล (Evaluation)

บันทึกในคำอธิบาย PR ทุกครั้ง เพื่อดูว่า agent ตัวไหนทำงานดีและควรปรับอะไร:

- CI ผ่านตั้งแต่รอบแรกหรือไม่
- QA ขอแก้กี่รอบ
- ผ่านเงื่อนไขยอมรับครบทุกข้อหรือไม่
- ใช้เวลาตั้งแต่เปิด PR จน merge นานเท่าไร
