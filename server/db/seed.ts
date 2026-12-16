// ข้อมูลเดโมสำหรับพัฒนาและทดสอบ: รัน `npm run db:seed`
// ลบข้อมูลเดิมทั้งหมดแล้วใส่ใหม่ (รันซ้ำได้) จึงห้ามรันกับฐานข้อมูลจริง
import { existsSync } from 'node:fs'
import { hash } from '@node-rs/argon2'
import { sql } from 'drizzle-orm'
import { createDb } from './index'
import { cohorts, companies, logEntries, logEntryTags, students, tags, users } from './schema'

// ค่าที่ตั้งใน environment อยู่แล้วจะไม่ถูกทับ
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is not set (ดู .env.example)`)
  }
  return value
}

if (process.env.NODE_ENV === 'production') {
  throw new Error('db:seed ลบข้อมูลทั้งหมด ห้ามรันเมื่อ NODE_ENV=production')
}

// ต้องยืนยันตั้งใจรันเอง กันเผลอรันกับฐานข้อมูลที่ไม่ใช่ของเครื่องตัวเอง
if (process.env.ALLOW_SEED !== '1') {
  throw new Error('db:seed ลบข้อมูลทั้งหมด ต้องตั้ง ALLOW_SEED=1 ก่อนรัน (ดู .env.example)')
}

const databaseUrl = requireEnv('DATABASE_URL')
const seedPassword = requireEnv('SEED_PASSWORD')
if (seedPassword.length < 8) {
  throw new Error('SEED_PASSWORD ต้องยาวอย่างน้อย 8 ตัวอักษร')
}

const ADVISORS = [
  { email: 'advisor1@jodjob.test', name: 'อ.สมชาย ใจดี' },
  { email: 'advisor2@jodjob.test', name: 'อ.สุดา รักสอน' }
]

const STUDENT_NAMES = [
  'กิตติ พากเพียร',
  'ชนิดา ตั้งใจ',
  'ณัฐพล ขยันยิ่ง',
  'ธนพร ใฝ่รู้',
  'ปิยะ มุ่งมั่น',
  'พิมพ์ชนก ศรีสุข',
  'ภูมิ เก่งกาจ',
  'วรรณา แสงทอง',
  'ศุภชัย ทองดี',
  'อรุณี ยิ้มแย้ม'
]

const COMPANIES = [
  { name: 'บริษัท ตัวอย่างซอฟต์ จำกัด', address: 'ถนนสีลม เขตบางรัก กรุงเทพฯ', lat: 13.7286, lng: 100.534 },
  {
    name: 'บริษัท เดโม่ดิจิทัล จำกัด',
    address: 'ถนนวิภาวดีรังสิต เขตจตุจักร กรุงเทพฯ',
    lat: 13.816,
    lng: 100.56
  },
  { name: 'บริษัท ทดสอบเทค จำกัด', address: 'ถนนแจ้งวัฒนะ อ.ปากเกร็ด นนทบุรี', lat: 13.903, lng: 100.528 }
]

const TAGS = ['Vue', 'Nuxt', 'SQL', 'Git', 'Docker']

// [นักศึกษาลำดับที่, วันที่, ชั่วโมง, ทำอะไร, ได้เรียนรู้อะไร, ปัญหา, แท็ก]
const LOGS: [number, string, number, string, string | null, string | null, string[]][] = [
  [
    0,
    '2026-11-02',
    8,
    'ปฐมนิเทศ รับเครื่องและติดตั้งเครื่องมือพัฒนา',
    'รู้จักทีมและขั้นตอนการทำงานของบริษัท',
    null,
    ['Git']
  ],
  [
    0,
    '2026-11-03',
    8,
    'อ่านโค้ดโปรเจกต์หลักและรันบนเครื่องตัวเอง',
    'โครงสร้างโปรเจกต์ Nuxt ของบริษัท',
    'รัน Docker ไม่ขึ้นเพราะพอร์ตชน',
    ['Nuxt', 'Docker']
  ],
  [0, '2026-11-04', 7.5, 'แก้บั๊กหน้าแสดงรายการสินค้า', 'ใช้ Vue Devtools ไล่ดู state', null, ['Vue']],
  [
    0,
    '2026-11-05',
    8,
    'เขียน query รายงานยอดขายรายเดือน',
    'การใช้ GROUP BY กับ date_trunc',
    'query ช้าเพราะไม่มี index',
    ['SQL']
  ],
  [1, '2026-11-02', 8, 'ปฐมนิเทศและตั้งค่าบัญชี Git ของบริษัท', 'Git flow ที่ทีมใช้', null, ['Git']],
  [
    1,
    '2026-11-03',
    8,
    'ทำหน้าฟอร์มสมัครสมาชิกด้วย Nuxt UI',
    'การตรวจข้อมูลด้วย Zod',
    null,
    ['Nuxt', 'Vue']
  ],
  [
    1,
    '2026-11-04',
    6,
    'ประชุมกับลูกค้าและจดความต้องการ',
    'การถามคำถามให้ได้ความต้องการที่ชัดเจน',
    'ลูกค้าเปลี่ยนความต้องการระหว่างประชุม',
    []
  ],
  [2, '2026-11-02', 8, 'ศึกษาระบบฐานข้อมูลของบริษัท', 'อ่าน ER diagram ของระบบเดิม', null, ['SQL']],
  [
    2,
    '2026-11-03',
    8,
    'เขียน migration เพิ่มตารางใหม่',
    'migration ต้องย้อนกลับได้',
    'ลืมใส่ index ให้ foreign key',
    ['SQL', 'Docker']
  ],
  [
    3,
    '2026-11-02',
    8,
    'ติดตั้ง Docker และรันระบบทั้งหมดด้วย compose',
    'แนวคิด container และ volume',
    null,
    ['Docker']
  ],
  [3, '2026-11-03', 8, 'แก้ CSS หน้า dashboard ให้แสดงผลบนมือถือ', 'Tailwind breakpoint', null, ['Vue']],
  [5, '2026-11-02', 8, 'ปฐมนิเทศและอ่านเอกสารระบบ', null, null, []],
  [
    5,
    '2026-11-03',
    8,
    'ทำ API ดึงข้อมูลลูกค้า',
    'Nitro server routes',
    'สับสนเรื่อง async/await',
    ['Nuxt']
  ],
  [6, '2026-11-02', 8, 'รีวิวโค้ดกับพี่เลี้ยง', 'การเขียน commit message ที่ดี', null, ['Git']],
  [6, '2026-11-03', 4, 'ลาครึ่งวัน ช่วงบ่ายแก้บั๊กหน้า login', 'การดู log ฝั่ง server', null, ['Nuxt']]
]

async function main() {
  const target = new URL(databaseUrl)
  console.log(
    `กำลังล้างและใส่ข้อมูลเดโมใน ${target.hostname}:${target.port || '5432'}${target.pathname}`
  )
  const { db, client } = createDb(databaseUrl, { max: 1, onnotice: () => {} })
  const hashPassword = () => hash(seedPassword)

  try {
    await db.transaction(async (tx) => {
      // ล้างทุกตาราง (รวม audit_logs: TRUNCATE ไม่ติด trigger กันแก้/ลบรายแถว)
      await tx.execute(sql`
        TRUNCATE TABLE
          audit_logs, report_reviews, reports, scores, rubric_items, presentation_slots,
          comments, attachments, log_entry_tags, tags, log_entries, students,
          companies, cohorts, sessions, users
        RESTART IDENTITY CASCADE
      `)

      const [cohort] = await tx
        .insert(cohorts)
        .values({
          name: '2/2569',
          startDate: '2026-11-01',
          endDate: '2027-02-28'
        })
        .returning()

      const insertedCompanies = await tx.insert(companies).values(COMPANIES).returning()

      await tx.insert(users).values([
        {
          email: 'admin@jodjob.test',
          name: 'ผู้ดูแลระบบ',
          role: 'admin' as const,
          passwordHash: await hashPassword(),
          mustChangePassword: true
        },
        // ซูเปอร์แอดมินเดโม (SYS-1) บนเครื่องจริงใช้ npm run db:create-superadmin แทน
        {
          email: 'superadmin@jodjob.test',
          name: 'ซูเปอร์แอดมิน',
          role: 'superadmin' as const,
          passwordHash: await hashPassword(),
          mustChangePassword: true
        }
      ])

      const advisorRows = await tx
        .insert(users)
        .values(
          await Promise.all(
            ADVISORS.map(async (a) => ({
              ...a,
              role: 'advisor' as const,
              passwordHash: await hashPassword(),
              mustChangePassword: true
            }))
          )
        )
        .returning()

      const studentUsers = await tx
        .insert(users)
        .values(
          await Promise.all(
            STUDENT_NAMES.map(async (name, i) => ({
              email: `student${String(i + 1).padStart(2, '0')}@jodjob.test`,
              name,
              role: 'student' as const,
              passwordHash: await hashPassword(),
              mustChangePassword: true
            }))
          )
        )
        .returning()

      const studentRows = await tx
        .insert(students)
        .values(
          studentUsers.map((u, i) => ({
            userId: u.id,
            // รหัสสมมติ ไม่ใช่รหัสนักศึกษาจริง
            studentCode: `69000000${String(i + 1).padStart(2, '0')}`,
            cohortId: cohort!.id,
            // แบ่งครึ่ง: 5 คนแรกอาจารย์คนที่ 1, 5 คนหลังอาจารย์คนที่ 2
            advisorId: advisorRows[i < 5 ? 0 : 1]!.id,
            companyId: insertedCompanies[i % insertedCompanies.length]!.id,
            position: i % 2 === 0 ? 'Frontend Developer Intern' : 'Backend Developer Intern'
          }))
        )
        .returning()

      const tagRows = await tx
        .insert(tags)
        .values(TAGS.map((name) => ({ name })))
        .returning()
      const tagIdByName = new Map(tagRows.map((t) => [t.name, t.id]))

      const logRows = await tx
        .insert(logEntries)
        .values(
          LOGS.map(([studentIndex, workDate, hours, did, learned, problem]) => ({
            studentId: studentRows[studentIndex]!.id,
            workDate,
            hours,
            did,
            learned,
            problem
          }))
        )
        .returning()

      const links = logRows.flatMap((log, i) =>
        LOGS[i]![6].map((tagName) => ({ logEntryId: log.id, tagId: tagIdByName.get(tagName)! }))
      )
      if (links.length > 0) {
        await tx.insert(logEntryTags).values(links)
      }

      console.log(
        `seed เสร็จ: 1 รุ่น, ${insertedCompanies.length} บริษัท, 1 แอดมิน, 1 ซูเปอร์แอดมิน, ${advisorRows.length} อาจารย์, ` +
          `${studentRows.length} นักศึกษา, ${logRows.length} บันทึก, ${tagRows.length} แท็ก`
      )
    })
  } finally {
    await client.end()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
