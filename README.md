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

### ล็อกอิน (AUTH-1)

- API: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` รายละเอียดใน [docs/api/auth.md](docs/api/auth.md)
- session เป็น cookie แบบ sealed (httpOnly, Secure, SameSite=Lax) ของ `nuxt-auth-utils` ต้องตั้ง `NUXT_APP_SECRET` (อย่างน้อย 32 ตัวอักษร) ใน `.env`
- ใส่รหัสผิด 5 ครั้งติดกัน บัญชีถูกล็อก 15 นาที ทุกการล็อกอิน/ล็อกเอาต์เขียนลง `audit_logs`
- `npm test` รันเฉพาะ unit test ส่วน `npm run test:integration` ต้องมี `DATABASE_URL` ที่ migrate แล้ว (ไม่ตั้งจะข้าม)

### คำสั่งที่ใช้บ่อย

| คำสั่ง                                             | ใช้ทำอะไร                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `npm run dev`                                    | รันโหมดพัฒนา                                                                                   |
| `npm run build`                                  | build สำหรับ production                                                                       |
| `npm run typecheck`                              | ตรวจ TypeScript                                                                              |
| `npm run db:generate`                            | สร้าง migration จาก schema                                                                    |
| `npm run db:migrate`                             | รัน migration                                                                                 |
| `npm run db:seed`                                | ใส่ข้อมูลเดโม                                                                                   |
| `npm run db:create-superadmin -- <email> "<ชื่อ>"` | สร้างซูเปอร์แอดมินคนแรก (production: `node .output/server/create-superadmin.mjs <email> "<ชื่อ>"`) |
| `docker build --target production -t jodjob .`   | สร้าง image สำหรับ production                                                                  |

หมายเหตุซูเปอร์แอดมิน (SYS-1):

- ควรมีซูเปอร์แอดมินอย่างน้อย 2 คน ถ้ามีคนเดียวแล้วลืมรหัส ไม่มีใครรีเซ็ตให้ได้ (คำสั่งสร้างคนแรกจะไม่ยอมทำงานเมื่อมีซูเปอร์แอดมินอยู่แล้ว)
- คำสั่งนี้พิมพ์รหัสผ่านครั้งแรกออกหน้าจอ บน Docker ให้รันด้วย `docker compose exec app node .output/server/create-superadmin.mjs ...` หรือ `docker compose run --rm ...` เพื่อไม่ให้รหัสค้างใน log ของ container

### ติดตั้งฟอนต์และแปลง PDF (RPT-2)

นักศึกษาดาวน์โหลดเล่มได้ 2 แบบที่หน้า `/student/report`: Word (`.docx` สร้างด้วยไลบรารี `docx` ใช้ได้ทุกเครื่อง) และ PDF (แปลงจาก `.docx` ด้วย LibreOffice)

- เครื่องที่ไม่มี LibreOffice: ปุ่ม PDF ตอบ 503 "ระบบแปลง PDF ยังไม่พร้อมใช้งาน" ส่วน Word ใช้ได้ปกติ
- รัน PDF ในเครื่อง: ติดตั้ง LibreOffice แล้วให้คำสั่ง `soffice` อยู่ใน PATH หรือตั้ง `NUXT_SOFFICE_PATH` เป็น path เต็ม
  เช่น `NUXT_SOFFICE_PATH="C:\Program Files\LibreOffice\program\soffice.exe"` (ค่าเริ่มต้น `soffice`) หรือใช้ image production ด้านล่าง
- image production (`Dockerfile` stage `production`) ติดตั้ง `libreoffice-writer`, `font-noto-thai`, `font-dejavu`, `fontconfig` ให้แล้ว
- ฟอนต์ TH Sarabun New ไม่อยู่ใน Git ต้องวางเอง: คัดลอก `THSarabunNew*.ttf` 4 ไฟล์ไปไว้ที่ `docker/fonts/` ก่อน `docker build`
  (รายละเอียดใน `docker/fonts/README.md`) ถ้าไม่วาง image ยัง build ได้แต่ PDF ใช้ Noto Sans Thai แทน ขนาดตัวอักษรจะไม่ตรงกับ Word
  ส่วนไฟล์ `.docx` ระบุฟอนต์ TH Sarabun New เสมอ Word ของผู้ใช้ต้องมีฟอนต์นี้ (Windows ของมหาวิทยาลัยส่วนใหญ่มีอยู่แล้ว)
- จำกัดการแปลง PDF: คนละ 1 งานพร้อมกัน (429) ทั้ง process ไม่เกิน 2 งาน (503) แต่ละงาน timeout 60 วินาที

## CI/CD

### CI (`.github/workflows/ci.yml`)

รันทุก Pull Request (รวม PR ที่ต่อจาก PR อื่น) และทุกครั้งที่ push เข้า `main` ถ้า push ซ้ำเข้า PR เดิม รอบเก่าจะถูกยกเลิกอัตโนมัติ มี 3 job (ใช้เป็น required checks):

| job      | ทำอะไร                                                                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci`     | `npm ci` → `lint` → `format:check` → `typecheck` → `test` → `build`                                                                                                                                                         |
| `db`     | เปิด PostgreSQL/PostGIS (`postgis/postgis:17-3.5` เหมือน compose) → `db:migrate` → `db:seed` → `test:integration` → `build` → รัน `node .output/server/index.mjs` แล้วเช็คว่า `/api/health` ตอบ `db: true` และลอง login/me/logout |
| `docker` | build production image (`--target production`) โดยไม่ push ใช้ cache ของ GitHub Actions                                                                                                                                       |

ค่า `DATABASE_URL`, `SEED_PASSWORD`, `NUXT_APP_SECRET` ใน job `db` เป็นค่าทดสอบสำหรับ CI เท่านั้น ไม่ใช่ความลับจริง

### CD (`.github/workflows/cd.yml`)

1. push เข้า `main` (หรือ push tag `v*`) → job `image` build production image แล้ว push ไป GitHub Container Registry ที่ `ghcr.io/pasitpukang/jodjob` ด้วย `GITHUB_TOKEN` (ไม่ต้องตั้ง secret เพิ่ม)
2. tag ของ image: `sha-<short>` ทุกครั้ง, `latest` เมื่อ push เข้า `main`, และ semver (`1.2.3`, `1.2`) เมื่อ push tag เช่น `v1.2.3`
3. job `deploy` (environment `production`) ทำงานต่อจาก `image` **เฉพาะเมื่อมี secret `DEPLOY_HOST`** ถ้าไม่มีจะข้ามขั้นตอน SSH เอาไว้ใช้ตอนซื้อ VPS แล้ว: SSH เข้าเครื่องแล้วรัน `cd /opt/jodjob && docker compose pull && docker compose run --rm app node .output/migrate.mjs && docker compose up -d` (production image ไม่มี npm script/drizzle-kit จึงใช้ `migrate.mjs` ที่ bundle ไว้ตอน build และอ่าน migration จาก `/app/migrations`)

secrets ที่ต้องตั้ง (Settings → Environments → `production` → Secrets) เมื่อจะใช้ deploy: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (private key) และ `DEPLOY_SSH_FINGERPRINT` (ไม่บังคับแต่แนะนำ: fingerprint ของ host key VPS ดูได้จาก `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` ใช้กัน MITM) และบน VPS ต้องมี `/opt/jodjob/docker-compose.yml` ที่ใช้ image จาก ghcr.io (compose ในรีโปนี้เป็นของ dev ใช้ตรง ๆ ไม่ได้) ถ้า package เป็น private ต้อง `docker login ghcr.io` บน VPS ด้วย

ความปลอดภัยตอน deploy: แอปตั้ง security headers เองทุก route (ดู `docs/api/auth.md` หัวข้อ Security headers และ rate limit) แต่ไม่ตั้ง HSTS ให้ reverse proxy ที่ทำ TLS ตั้ง `Strict-Transport-Security: max-age=31536000` และ rate limit ของ login นับตาม IP ของ socket ถ้ามี proxy อยู่หน้าแอปต้องตั้งให้แอปเห็น IP จริงก่อน (รายละเอียดในเอกสารเดียวกัน)

### Dependabot

`.github/dependabot.yml` ตรวจ npm และ GitHub Actions ทุกสัปดาห์ เปิด PR ได้พร้อมกันไม่เกิน 5 และรวม minor/patch เป็น PR เดียว

### สิ่งที่คนต้องตั้งเองใน GitHub

Settings → Rules → Rulesets (ของ `main`) → เปิด "Require status checks to pass" แล้วเพิ่ม check ชื่อ `ci`, `db` และ `docker` เพื่อให้ merge ไม่ได้ถ้าไม่ผ่าน
