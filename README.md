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

ยังไม่มีโค้ด จะเพิ่มใน Sprint 1 (สตอรี่ FND-1): `docker compose up`
