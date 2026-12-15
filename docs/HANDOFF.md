# ส่งต่องาน (Handoff)

อัปเดตล่าสุด 15 ธ.ค. 2026 ตอนย้ายงานจากแชท claude.ai มาทำต่อใน VS Code
เมื่อสถานะเปลี่ยน (merge สตอรี่, ตัดสินใจเรื่องสำคัญ) ให้อัปเดตไฟล์นี้ใน PR เดียวกัน

## โปรเจกต์โดยย่อ

JodJob (จดจ๊อบ) คือระบบ Logbook ฝึกงาน ใช้เป็นโปรเจกต์จบ พรีเซนต์เดือนมีนาคม

- role มี 3 แบบ: นักศึกษา อาจารย์นิเทศ และแอดมิน (ไม่มีพี่เลี้ยงบริษัท)
- นักศึกษาเขียนบันทึกรายวัน ระบบสรุปเป็นงานพรีเซนต์ และสร้างรูปเล่มรายงาน (.docx/PDF) หลังพรีเซนต์
- ทุกอย่างต้องใช้ของฟรีระหว่างพัฒนา จะซื้อ host ตอนขึ้นใช้งานจริง

## ลิงก์

| อะไร                          | ที่อยู่                                                    |
| ----------------------------- | -------------------------------------------------------- |
| Repo                          | https://github.com/PasitPukang/JodJob                    |
| สตอรี่                          | GitHub Issues label `story` (มี `epic:*`, `sprint:S0-S6`) |
| แผนพัฒนา (Claude Docs)         | https://claude.ai/artifact/9HZ8962stFRWMqjEy72cXC        |
| บอร์ดงาน                       | https://claude.ai/artifact/2K6JEqpBVDmAAKh9DakEox        |
| ภาพร่างหน้าจอ                   | https://claude.ai/artifact/D1bSRg6sQDhL5UZLhbwfh7        |
| ออฟฟิศ Agent 3D                | https://claude.ai/artifact/WA3NRykqfpAes8s3QUJ6RU        |

บอร์ดงานกับออฟฟิศ 3D แก้ได้จากแชท claude.ai เท่านั้น ถ้าทำงานใน VS Code ให้ใช้ GitHub Issues/PR เป็นสถานะหลัก

## สถานะตอนนี้

เสร็จและ merge แล้ว:

- S0-4, S0-5 (ภาพร่างหน้าจอ), S0-6 (ทดลอง export .docx ภาษาไทย ดู `spikes/docx-thai`)
- FND-1 ตั้งโปรเจกต์, FND-2 CI, FND-3 ฐานข้อมูล 16 ตาราง + seed, FND-4 CI/CD

- AUTH-1 ล็อกอิน (#48)

กำลังทำ:

- **AUTH-2** (#11) branch `feat/AUTH-2-first-password-change` เปลี่ยนรหัสครั้งแรก รอเปิด PR

เลื่อนไว้ก่อน:

- S0-1 ขอแบบฟอร์มเล่มของคณะ (ต้องได้ก่อน Sprint 5 / RPT-1)
- S0-2 ถามเกณฑ์ให้คะแนนพรีเซนต์ (ต้องได้ก่อน Sprint 4 / SLOT-2)
- S0-3 หาเพื่อนทดลองใช้ 10 คน (ก่อน 19 ม.ค.)

## ทำต่อตามลำดับ

1. ปิด **AUTH-2** (#11): QA รีวิว แล้ว merge
2. **AUTH-3** (#12) ต่อยอด `requireRole()` ใน `server/utils/auth.ts`: เพิ่ม `canAccessStudent` และ route middleware ฝั่งหน้าเว็บ
3. Sprint 2: LOG-1 ถึง LOG-4 แล้วตามลำดับใน `docs/plan.md`

ทุกสตอรี่แตก branch จาก `main` โดยตรง ห้ามแตกจาก branch ของสตอรี่อื่น (เคยทำแล้วเกิด conflict ตอน squash merge)

## เรื่องที่ต้องรู้ (เรียนรู้มาแล้ว)

- **Env:** nuxt-auth-utils 0.6.4 ใช้ `NUXT_APP_SECRET` ไม่ใช่ `NUXT_SESSION_PASSWORD` แล้ว (`.env` ของเครื่องต้องเปลี่ยนชื่อ)
- **Auth:**
  - API ที่ต้องล็อกอินต้องเรียก `requireRole(event, ...roles)` เสมอ ห้ามใช้ `requireUserSession()` เพราะตรวจแค่ cookie
  - `requireRole` ปฏิเสธผู้ใช้ที่ `mustChangePassword` (403) ใช้ `requireLogin` เฉพาะ API ที่ต้องเรียกได้ก่อนเปลี่ยนรหัส
  - หน้าเว็บอ่านผู้ใช้จาก `useUserSession()` ต้อง `fetch()` ใหม่หลัง login/logout/เปลี่ยนรหัส (ทำใน `useAuth` แล้ว)
  - session ผูกกับตาราง `sessions` ผ่าน `server/plugins/session.ts`
- **Login:** รับเฉพาะ `application/json` (กัน login CSRF) ข้อความ error เป็นภาษาไทยใน `shared/schemas/auth.ts`
- **DB:**
  - FK ประวัติใช้ `restrict` (cascade เฉพาะ sessions, log_entry_tags, attachments)
  - `audit_logs` เป็น append-only ด้วย trigger จึงลบ user ที่มี audit ไม่ได้
  - seed ต้องมี `ALLOW_SEED=1` และ `SEED_PASSWORD`
- **Docker:**
  - port ผูกกับ `127.0.0.1` เท่านั้น
  - prod image รัน `USER node` และ migrate ด้วย `.output/migrate.mjs`
- **วันทำงาน:** `countWorkdays` นับจากเที่ยงวันเพื่อกันปัญหา DST
- **docx ภาษาไทย:** ต้องตั้งฟอนต์ complex script (cs) + `sizeComplexScript` และกำหนด `columnWidths` ของตารางเอง ตัวแปลง PDF ต้องติดตั้ง TH Sarabun New
- **ทุกสตอรี่ต้องมี test ที่รันใน CI:**
  - unit อยู่ใน `tests/unit`
  - integration ใน `tests/integration` (job `db` ใน CI ต้องมี `DATABASE_URL`)
- **Prettier:** ignore `docs/`, `scripts/issues.json`, `spikes/` อย่าจัดรูปไฟล์พวกนี้ใน PR ที่ไม่เกี่ยว

## งานค้างเล็กๆ (จาก QA)

- ตั้ง required status checks `ci`, `db`, `docker` ใน ruleset ของ `main` (คนต้องทำใน GitHub)
- เพิ่มข้อ "ทุกสตอรี่ต้องมี test ที่รันใน CI" ลง Definition of Done ใน `AGENTS.md`
- README: เพิ่มคำสั่ง `copy` สำหรับคนใช้ cmd
- rate limit ตาม IP สำหรับ login และ `failed_attempts` ที่ไม่หมดอายุ
- integration test ทิ้ง user `it-*@jodjob.test` ไว้ใน DB
- ตั้ง CSP และ X-Frame-Options (ตอนนี้โหลด Google Fonts จากภายนอก)
- `npm audit` แจ้งเรื่อง tar

## คำสั่งที่ใช้บ่อย

```bash
docker compose up -d db          # PostgreSQL + PostGIS
npm run db:migrate
ALLOW_SEED=1 SEED_PASSWORD=... npm run db:seed
npm run dev
npm run lint && npm run typecheck && npm test
npm run test:integration          # ต้องตั้ง DATABASE_URL
```

เปิด PR ด้วย `gh pr create` (ถ้า GraphQL ถูกบล็อกให้ใช้ `gh api repos/PasitPukang/JodJob/pulls`)
