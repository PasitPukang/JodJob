# JodJob (จดจ๊อบ)

ระบบบันทึกการฝึกงานและสร้างรายงานอัตโนมัติสำหรับนักศึกษาฝึกงาน
Internship Logbook and Automated Report Generation System

> จดวันละนาที จนจบฝึกงาน

นักศึกษาจดบันทึกฝึกงานรายวัน แล้วระบบสร้างงานพรีเซ็นและรูปเล่มรายงาน (.docx / PDF) จากบันทึกชุดเดียวกัน
อาจารย์ติดตามความคืบหน้า ให้คะแนนพรีเซ็น และอนุมัติเล่มได้ในระบบ

## ผู้ใช้

- นักศึกษา: จดบันทึก สร้างสรุปพรีเซ็น สร้างรูปเล่ม
- อาจารย์: ติดตาม คอมเมนต์ ให้คะแนน อนุมัติเล่ม
- แอดมิน: จัดการรุ่น ผู้ใช้ เกณฑ์คะแนน audit log

## Tech stack

Nuxt 4 · Vue 3 · Nuxt UI · Tailwind · Zod · PostgreSQL + PostGIS · Drizzle ORM · docx + LibreOffice · ArcGIS Maps SDK · Vitest · Playwright · Docker Compose · GitHub Actions

## เอกสาร

- [docs/plan.md](docs/plan.md): แผนพัฒนา ขอบเขต สิทธิ์ ฐานข้อมูล User Story และ Git workflow
- [docs/board.html](docs/board.html): บอร์ดงานแบบ Jira (เปิดในเบราว์เซอร์ได้เลย สถานะเก็บในเบราว์เซอร์นั้น)

## Git workflow (ย่อ)

1. แตก branch จาก `main` ตาม ID สตอรี่ เช่น `feat/LOG-1-daily-log-form`
2. commit แบบ Conventional Commits เช่น `feat(log): add daily log form (LOG-1)`
3. push แล้วเปิด MR เข้า `main` ใส่ `Closes #<Issue>`
4. CI ผ่านและรีวิวแล้วค่อย Squash merge

## วิธีรัน

### รันด้วย Docker (แนะนำ)

ต้องติดตั้ง [Docker](https://docs.docker.com/get-docker/) ก่อน

```bash
cp .env.example .env     # สร้างไฟล์ตั้งค่า แล้วแก้ค่าใน .env ตามต้องการ
docker compose up        # เริ่มทั้งแอปและฐานข้อมูล (ครั้งแรกจะ build นานหน่อย)
```

เปิด <http://localhost:3000> ในเบราว์เซอร์ ตรวจสถานะได้ที่ <http://localhost:3000/api/health>

- แก้โค้ดแล้วหน้าเว็บรีโหลดให้เอง (live reload)
- หยุด: `Ctrl+C` หรือ `docker compose down` (เพิ่ม `-v` ถ้าต้องการลบข้อมูลฐานข้อมูลด้วย)

### รันโดยไม่ใช้ Docker

ต้องมี Node.js 22 ขึ้นไป

```bash
cp .env.example .env
npm install
npm run dev              # เปิด http://localhost:3000
```

ต้องมี PostgreSQL ที่ต่อได้ตาม `DATABASE_URL` ใน `.env` (เช่นรันเฉพาะฐานข้อมูลด้วย `docker compose up db`)

### ฐานข้อมูล (Drizzle)

schema อยู่ที่ `server/db/schema.ts` (16 ตาราง) และ migration อยู่ที่ `server/db/migrations/` ห้ามแก้ฐานข้อมูลด้วยมือ

```bash
docker compose up -d db  # เปิดฐานข้อมูล
npm run db:migrate       # สร้าง/อัปเดตตารางตาม migration
npm run db:seed          # ลบข้อมูลเดิมแล้วใส่ข้อมูลเดโม (รันซ้ำได้ ต้องตั้ง ALLOW_SEED=1 ใน .env ก่อน)
```

- แก้ `schema.ts` แล้วรัน `npm run db:generate` เพื่อสร้างไฟล์ migration ใหม่ แล้ว commit ไฟล์นั้นด้วย
- ข้อมูลเดโม: รุ่น 2/2569, แอดมิน `admin@jodjob.test`, อาจารย์ `advisor1@jodjob.test` และ `advisor2@jodjob.test`, นักศึกษา `student01@jodjob.test` ถึง `student10@jodjob.test` รหัสผ่านทุกคนคือค่า `SEED_PASSWORD` ใน `.env`
- `db:seed` ลบข้อมูลทั้งหมดก่อนใส่ใหม่ ห้ามรันกับฐานข้อมูลจริง (สคริปต์จะรันเฉพาะเมื่อ `ALLOW_SEED=1` ไม่รันเมื่อ `NODE_ENV=production` และพิมพ์ host ของฐานข้อมูลก่อนล้างข้อมูล)
- ผู้ใช้ลบไม่ได้ถ้ายังมีประวัติ (บันทึก คอมเมนต์ เล่ม audit) ให้ปิดใช้งานด้วย `is_active` แทน
- `/api/health` ตอบ `db: true` เมื่อต่อฐานข้อมูลได้

### คำสั่งที่ใช้บ่อย

| คำสั่ง                                           | ใช้ทำอะไร                    |
| ---------------------------------------------- | --------------------------- |
| `npm run dev`                                  | รันโหมดพัฒนา                  |
| `npm run build`                                | build สำหรับ production      |
| `npm run typecheck`                            | ตรวจ TypeScript             |
| `npm run db:generate`                          | สร้าง migration จาก schema   |
| `npm run db:migrate`                           | รัน migration                |
| `npm run db:seed`                              | ใส่ข้อมูลเดโม                  |
| `docker build --target production -t jodjob .` | สร้าง image สำหรับ production |

## CI

GitHub Actions (`.github/workflows/ci.yml`) รันทุก Pull Request ที่เข้า `main` และทุกครั้งที่ push เข้า `main` ด้วย job เดียวชื่อ `ci` ตามลำดับ: `npm ci` → `npm run lint` → `npm run format:check` → `npm run typecheck` → `npm test` → `npm run build`

สิ่งที่คนต้องตั้งเองใน GitHub: Settings → Rules → Rulesets (ของ `main`) → เปิด "Require status checks to pass" แล้วเพิ่ม check ชื่อ `ci` เพื่อให้ merge ไม่ได้ถ้า CI ไม่ผ่าน
