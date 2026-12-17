# ส่งต่องาน (Handoff)

อัปเดตล่าสุด 17 ธ.ค. 2026 ก่อนพักงานช่วงโควตา Claude หมด (รีเซ็ตเสาร์ 10:00)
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

merge แล้ว (ดูสถานะจริงที่ GitHub Issues และบอร์ด):

- S0 ถึง S4 และงาน Sprint 5 ส่วนใหญ่: ADM-5/6, SLOT-1, PRE-2, SYS-1 ถึง SYS-4, redesign (#81), RPT-1 (#82), SYS-3 (#83), RPT-2 export Word/PDF (#84), QA-2 ความปลอดภัย (#85)

กำลังทำ:

- **RPT-3** (#28) ส่งเล่มและอาจารย์ตรวจเล่ม: PR #86 branch `feat/RPT-3-report-approval` CI ผ่าน ทดสอบในเบราว์เซอร์แล้ว (นักศึกษาส่ง, อาจารย์ส่งกลับ/อนุมัติ, มือถือ) รอ gg รีวิวและ merge
  - ยังไม่ได้ push: แก้ข้อความใน `app/pages/student/report.vue` (เว้นวรรคชื่ออาจารย์กับสถานะ)
  - บอร์ดยังเป็น doing ให้เปลี่ยนเป็น done หลัง merge

รอคนอื่น:

- MAP-1 รอ ArcGIS key (gg ตัดสินใจว่าจะสมัครไหม)
- SLOT-2 รอเกณฑ์ให้คะแนนพรีเซนต์ (issue #2)
- แบบฟอร์มเล่มของคณะ (issue #1) ยังไม่ได้
- QA-1 ต้องมีผู้ใช้จริงทดลอง

## ทำต่อตามลำดับ

1. merge PR #86 แล้วอัปเดตบอร์ด
2. **Snapshot เล่มตอนส่ง**: ตอนนี้เนื้อเล่มคำนวณสดจากบันทึก จึงเปลี่ยนได้หลังอนุมัติ (มีแค่ acknowledgement/conclusion ที่ถูกล็อก) ต้องมี migration
3. เทสต์ระดับ route ของ `requireRole`/`assertSameOrigin` (แบบ `tests/unit/student-access.test.ts`) และเช็กว่าอาจารย์ที่ถูกปิดบัญชีเข้า route ไม่ได้
4. `npm audit fix` (แก้ `tar` ระดับ high ได้โดยไม่ข้าม major) ส่วนที่เหลือ moderate อยู่ในสาย nuxt เป็นเครื่องมือ build อย่าแตะ
5. ฟีเจอร์ที่เสนอ: แจ้งเตือนในระบบ, แอดมินดูสถานะเล่มทั้งรุ่น + export Excel, สำรองฐานข้อมูล, ลืมรหัสผ่าน (ต้องใช้บริการอีเมล ถามก่อนสมัคร)
6. ปรับหน้าเก่า (admin, advisor, superadmin, slots, presentation) ให้เข้ากับธีม pastel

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
- **Report:** เล่มเก็บแค่ acknowledgement/conclusion/status ส่วนเนื้อหาคำนวณสด PDF แปลงด้วย LibreOffice ใน Docker (ฟอนต์ Noto Sans Thai; ถ้าอยากได้ TH Sarabun New ให้ใส่ `.ttf` ใน `docker/fonts/`) ยังไม่ได้เปิด docx ใน Word จริง
- **Audit:** action ใหม่ต้องเพิ่มทั้ง `server/services/audit.ts` และ `shared/schemas/audit.ts` (สองไฟล์นี้ conflict บ่อยเมื่อหลาย PR ชนกัน)
- **Rate limit:** login 20/นาทีต่อ IP และต่ออีเมล, เปลี่ยนรหัส 10/นาทีต่อผู้ใช้ เก็บในหน่วยความจำต่อ process หลัง reverse proxy ต้องให้ `requestIp` อ่าน IP จริง และ HSTS ตั้งที่ proxy
- **ทดสอบในเครื่อง:** ต้องเปิด Docker Desktop แล้ว `docker start jodjob-db-1` (พอร์ต 5433) ก่อนรัน dev server หรือ integration test
- **Git:** hook ในเครื่องบล็อก commit/push ที่ Claude สั่ง gg เป็นคนรันเอง

## งานค้างเล็กๆ (จาก QA)

- ตั้ง required status checks `ci`, `db`, `docker` ใน ruleset ของ `main` (คนต้องทำใน GitHub)
- เพิ่มข้อ "ทุกสตอรี่ต้องมี test ที่รันใน CI" ลง Definition of Done ใน `AGENTS.md`
- README: เพิ่มคำสั่ง `copy` สำหรับคนใช้ cmd
- LOW-4: prod image สร้าง `/app/uploads` ไม่ได้เพราะรันเป็น `USER node`
- integration test ทิ้ง user `it-*@jodjob.test` ไว้ใน DB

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
