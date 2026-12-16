// Drizzle schema ของ JodJob ทั้ง 16 ตาราง (ดู docs/plan.md หัวข้อ "โครงสร้างฐานข้อมูล")
// แก้ไฟล์นี้แล้วรัน `npm run db:generate` เพื่อสร้าง migration ใหม่ ห้ามแก้ฐานข้อมูลด้วยมือ
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar
} from 'drizzle-orm/pg-core'

// นโยบาย foreign key: ข้อมูลที่เป็นประวัติ (บันทึก คอมเมนต์ คะแนน เล่ม audit) ใช้ restrict
// เพื่อไม่ให้การลบผู้ใช้หรือนักศึกษาลบประวัติตามไปเงียบๆ ให้ปิดใช้งานผู้ใช้ (is_active) แทน
// cascade ใช้เฉพาะแถวลูกล้วนๆ: sessions, log_entry_tags, attachments

// ---------- enum ----------

export const userRole = pgEnum('user_role', ['student', 'advisor', 'admin', 'superadmin'])
export const reportStatus = pgEnum('report_status', ['draft', 'submitted', 'revise', 'approved'])
export const reviewDecision = pgEnum('review_decision', ['revise', 'approved'])

// ---------- คอลัมน์ที่ทุกตารางมี ----------

// สร้าง builder ใหม่ทุกครั้ง ไม่ใช้ object เดียวกันหลายตาราง
const id = () => uuid('id').primaryKey().defaultRandom()
const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
})

// ---------- ผู้ใช้และ session ----------

export const users = pgTable(
  'users',
  {
    id: id(),
    // เก็บเป็นตัวพิมพ์เล็กเสมอ (แปลงก่อนบันทึกในชั้น API)
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    role: userRole('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    // AUTH-1/2: บังคับเปลี่ยนรหัสครั้งแรก และล็อกบัญชีเมื่อใส่รหัสผิดหลายครั้ง
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    ...timestamps()
  },
  (t) => [check('users_failed_attempts_check', sql`${t.failedAttempts} >= 0`)]
)

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ip: varchar('ip', { length: 45 }),
    ...timestamps()
  },
  (t) => [
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt)
  ]
)

// ---------- ค่าตั้งของระบบ (SYS-2) ----------

// หนึ่งแถวต่อคีย์ ค่าตรวจด้วย SETTING_SCHEMAS ใน shared/schemas/settings.ts ไม่มีแถว = ค่าเริ่มต้น
export const systemSettings = pgTable('system_settings', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
})

// ---------- วันหยุด (SYS-3) ----------

// หนึ่งแถวต่อวัน วันที่อยู่ในตารางนี้ไม่นับเป็นวันขาด (workdaysBetween และ missingDays ใน overview)
export const holidays = pgTable('holidays', {
  date: date('date').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
})

// ---------- รุ่น บริษัท นักศึกษา ----------

export const cohorts = pgTable(
  'cohorts',
  {
    id: id(),
    name: varchar('name', { length: 100 }).notNull().unique(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    // แม่แบบเล่ม (path ไฟล์ .docx) แอดมินตั้งค่าได้ใน ADM
    reportTemplate: text('report_template'),
    ...timestamps()
  },
  (t) => [check('cohorts_date_range_check', sql`${t.endDate} >= ${t.startDate}`)]
)

export const companies = pgTable(
  'companies',
  {
    id: id(),
    name: varchar('name', { length: 200 }).notNull(),
    address: text('address'),
    // เก็บพิกัดเป็นตัวเลขไปก่อน ถ้าต้องค้นหาตามระยะทางค่อยเพิ่มคอลัมน์ PostGIS geometry ใน MAP-1
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    ...timestamps()
  },
  (t) => [
    check('companies_lat_check', sql`${t.lat} IS NULL OR (${t.lat} BETWEEN -90 AND 90)`),
    check('companies_lng_check', sql`${t.lng} IS NULL OR (${t.lng} BETWEEN -180 AND 180)`),
    // ชื่อซ้ำไม่ได้แบบไม่สนตัวพิมพ์ (ADM-5)
    uniqueIndex('companies_name_unique').on(sql`lower(${t.name})`)
  ]
)

export const students = pgTable(
  'students',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    studentCode: varchar('student_code', { length: 20 }).notNull().unique(),
    cohortId: uuid('cohort_id')
      .notNull()
      .references(() => cohorts.id, { onDelete: 'restrict' }),
    // users.id ของอาจารย์ที่ปรึกษา (role = advisor ตรวจในชั้น API)
    advisorId: uuid('advisor_id').references(() => users.id, { onDelete: 'set null' }),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    position: varchar('position', { length: 200 }),
    ...timestamps()
  },
  (t) => [
    index('students_advisor_id_idx').on(t.advisorId),
    index('students_cohort_id_idx').on(t.cohortId),
    index('students_company_id_idx').on(t.companyId)
  ]
)

// ---------- บันทึกรายวัน ----------

export const logEntries = pgTable(
  'log_entries',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    workDate: date('work_date').notNull(),
    hours: numeric('hours', { precision: 4, scale: 2, mode: 'number' }).notNull(),
    did: text('did').notNull(),
    learned: text('learned'),
    problem: text('problem'),
    // PRE-1: นักศึกษาปักหมุดบันทึกเด่นไว้ใช้ในสรุปพรีเซ็น
    isHighlight: boolean('is_highlight').notNull().default(false),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    ...timestamps()
  },
  (t) => [
    // 1 นักศึกษา 1 บันทึกต่อวัน และใช้เป็น index ค้นตามนักศึกษา + วันที่ด้วย
    unique('log_entries_student_id_work_date_unique').on(t.studentId, t.workDate),
    check('log_entries_hours_check', sql`${t.hours} >= 0 AND ${t.hours} <= 24`)
  ]
)

export const tags = pgTable('tags', {
  id: id(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  ...timestamps()
})

export const logEntryTags = pgTable(
  'log_entry_tags',
  {
    id: id(),
    logEntryId: uuid('log_entry_id')
      .notNull()
      .references(() => logEntries.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    ...timestamps()
  },
  (t) => [
    unique('log_entry_tags_log_entry_id_tag_id_unique').on(t.logEntryId, t.tagId),
    index('log_entry_tags_tag_id_idx').on(t.tagId)
  ]
)

export const attachments = pgTable(
  'attachments',
  {
    id: id(),
    logEntryId: uuid('log_entry_id')
      .notNull()
      .references(() => logEntries.id, { onDelete: 'cascade' }),
    // path ภายในโฟลเดอร์ uploads ไม่ใช่ชื่อไฟล์ที่ผู้ใช้ส่งมา
    filePath: text('file_path').notNull(),
    mime: varchar('mime', { length: 100 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    ...timestamps()
  },
  (t) => [
    index('attachments_log_entry_id_idx').on(t.logEntryId),
    check('attachments_size_bytes_check', sql`${t.sizeBytes} >= 0`)
  ]
)

export const comments = pgTable(
  'comments',
  {
    id: id(),
    logEntryId: uuid('log_entry_id')
      .notNull()
      .references(() => logEntries.id, { onDelete: 'restrict' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    ...timestamps()
  },
  (t) => [
    index('comments_log_entry_id_idx').on(t.logEntryId),
    index('comments_author_id_idx').on(t.authorId)
  ]
)

// ADV-2: เวลาที่ผู้ใช้เปิดเธรดคอมเมนต์ของบันทึกล่าสุด ใช้หาคอมเมนต์ใหม่ (จุดแจ้งเตือน)
// เป็นแถวลูกล้วนๆ ไม่ใช่ประวัติ จึง cascade แบบ sessions
export const commentReads = pgTable(
  'comment_reads',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    logEntryId: uuid('log_entry_id')
      .notNull()
      .references(() => logEntries.id, { onDelete: 'cascade' }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps()
  },
  (t) => [
    unique('comment_reads_user_id_log_entry_id_unique').on(t.userId, t.logEntryId),
    index('comment_reads_log_entry_id_idx').on(t.logEntryId)
  ]
)

// ---------- พรีเซ็นและคะแนน ----------

export const presentationSlots = pgTable(
  'presentation_slots',
  {
    id: id(),
    cohortId: uuid('cohort_id')
      .notNull()
      .references(() => cohorts.id, { onDelete: 'restrict' }),
    advisorId: uuid('advisor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    // null = ยังว่าง, นักศึกษา 1 คนจองได้ 1 รอบ (NULL หลายแถวไม่ชนกันใน unique)
    studentId: uuid('student_id')
      .unique()
      .references(() => students.id, { onDelete: 'restrict' }),
    ...timestamps()
  },
  (t) => [
    unique('presentation_slots_advisor_id_starts_at_unique').on(t.advisorId, t.startsAt),
    index('presentation_slots_cohort_id_idx').on(t.cohortId)
  ]
)

export const rubricItems = pgTable(
  'rubric_items',
  {
    id: id(),
    cohortId: uuid('cohort_id')
      .notNull()
      .references(() => cohorts.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 200 }).notNull(),
    maxScore: integer('max_score').notNull(),
    ...timestamps()
  },
  (t) => [
    index('rubric_items_cohort_id_idx').on(t.cohortId),
    check('rubric_items_max_score_check', sql`${t.maxScore} > 0`)
  ]
)

export const scores = pgTable(
  'scores',
  {
    id: id(),
    slotId: uuid('slot_id')
      .notNull()
      .references(() => presentationSlots.id, { onDelete: 'restrict' }),
    rubricItemId: uuid('rubric_item_id')
      .notNull()
      .references(() => rubricItems.id, { onDelete: 'restrict' }),
    // ต้องไม่เกิน rubric_items.max_score (ตรวจในชั้น API เพราะ CHECK ข้ามตารางไม่ได้)
    score: numeric('score', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    note: text('note'),
    ...timestamps()
  },
  (t) => [
    unique('scores_slot_id_rubric_item_id_unique').on(t.slotId, t.rubricItemId),
    check('scores_score_check', sql`${t.score} >= 0`)
  ]
)

// ---------- รูปเล่ม ----------

export const reports = pgTable(
  'reports',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    status: reportStatus('status').notNull().default('draft'),
    acknowledgement: text('acknowledgement'),
    conclusion: text('conclusion'),
    version: integer('version').notNull().default(1),
    ...timestamps()
  },
  (t) => [
    unique('reports_student_id_version_unique').on(t.studentId, t.version),
    check('reports_version_check', sql`${t.version} >= 1`)
  ]
)

export const reportReviews = pgTable(
  'report_reviews',
  {
    id: id(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'restrict' }),
    reviewerId: uuid('reviewer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    decision: reviewDecision('decision').notNull(),
    comment: text('comment'),
    ...timestamps()
  },
  (t) => [index('report_reviews_report_id_idx').on(t.reportId)]
)

// ---------- audit log ----------

// เพิ่มได้อย่างเดียว: migration 0001 มี trigger กัน UPDATE/DELETE
// actor_id เป็น restrict เพราะผู้ใช้ควรถูกปิดใช้งาน (is_active) ไม่ใช่ถูกลบ
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'restrict' }),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: varchar('target_id', { length: 100 }),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    ip: varchar('ip', { length: 45 }),
    ...timestamps()
  },
  (t) => [
    index('audit_logs_created_at_idx').on(t.createdAt),
    index('audit_logs_actor_id_idx').on(t.actorId)
  ]
)
