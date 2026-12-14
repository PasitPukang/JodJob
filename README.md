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

ตอนนี้แอปยังไม่เชื่อมฐานข้อมูล (จะเพิ่มในสตอรี่ FND-3) จึงรันได้โดยไม่ต้องมี PostgreSQL

### คำสั่งที่ใช้บ่อย

| คำสั่ง                                           | ใช้ทำอะไร                    |
| ---------------------------------------------- | --------------------------- |
| `npm run dev`                                  | รันโหมดพัฒนา                  |
| `npm run build`                                | build สำหรับ production      |
| `npm run typecheck`                            | ตรวจ TypeScript             |
| `docker build --target production -t jodjob .` | สร้าง image สำหรับ production |

## CI

GitHub Actions (`.github/workflows/ci.yml`) รันทุก Pull Request ที่เข้า `main` และทุกครั้งที่ push เข้า `main` ด้วย job เดียวชื่อ `ci` ตามลำดับ: `npm ci` → `npm run lint` → `npm run format:check` → `npm run typecheck` → `npm test` → `npm run build`

สิ่งที่คนต้องตั้งเองใน GitHub: Settings → Rules → Rulesets (ของ `main`) → เปิด "Require status checks to pass" แล้วเพิ่ม check ชื่อ `ci` เพื่อให้ merge ไม่ได้ถ้า CI ไม่ผ่าน
