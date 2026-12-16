// บริษัทที่ฝึกงาน (ADM-5) รับ db เป็นพารามิเตอร์เพื่อให้ test กับฐานข้อมูลจริงได้
// ทุกการเขียนอยู่ใน transaction เดียวกับ audit ส่วนการผูกนักศึกษากับบริษัทอยู่ใน updateUser (users-admin.ts)
// ไม่มีฟังก์ชันลบบริษัท: AC ไม่ได้ขอ และเล่มรายงานที่อนุมัติแล้วอ้างชื่อบริษัทอยู่
import { asc, count, eq } from 'drizzle-orm'
import type { CompanyInput, CompanyItem } from '../../shared/schemas/company'
import type { Db } from '../db'
import { companies, students } from '../db/schema'
import { recordAudit } from './audit'

export const DUPLICATE_COMPANY_MESSAGE = 'มีบริษัทชื่อนี้อยู่แล้ว'
export const COMPANY_NAME_UNIQUE = 'companies_name_unique'

// ซ้ำเฉพาะ unique ของชื่อบริษัท (23505 จาก constraint อื่นต้องโยนต่อ)
export function isDuplicateCompanyName(e: unknown): boolean {
  type PgErr = { code?: string; constraint_name?: string; constraint?: string }
  const err = e as (PgErr & { cause?: PgErr }) | null | undefined
  return [err, err?.cause].some(
    (x) => x?.code === '23505' && (x.constraint_name ?? x.constraint) === COMPANY_NAME_UNIQUE
  )
}

const companyFields = {
  id: companies.id,
  name: companies.name,
  address: companies.address,
  lat: companies.lat,
  lng: companies.lng
}

export async function listCompanies(db: Db): Promise<CompanyItem[]> {
  return db
    .select({ ...companyFields, studentCount: count(students.id) })
    .from(companies)
    .leftJoin(students, eq(students.companyId, companies.id))
    .groupBy(companies.id)
    .orderBy(asc(companies.name))
}

export type CompanyResult =
  | { kind: 'ok'; company: Omit<CompanyItem, 'studentCount'> }
  | { kind: 'duplicate' }
  | { kind: 'not_found' }

export async function createCompany(
  db: Db,
  input: CompanyInput,
  actorId: string,
  ip: string | null
): Promise<CompanyResult> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.insert(companies).values(input).returning(companyFields)
      await recordAudit(
        tx,
        'company_created',
        { actorId, targetType: 'company', targetId: row!.id, detail: { ...input } },
        ip
      )
      return { kind: 'ok' as const, company: row! }
    })
  } catch (e) {
    if (isDuplicateCompanyName(e)) return { kind: 'duplicate' }
    throw e
  }
}

export async function updateCompany(
  db: Db,
  id: string,
  input: CompanyInput,
  actorId: string,
  ip: string | null
): Promise<CompanyResult> {
  try {
    return await db.transaction(async (tx) => {
      // ล็อกแถวไว้ก่อน เพื่อให้ before ใน audit ตรงกับค่าที่ถูกแทนจริง
      const [current] = await tx
        .select(companyFields)
        .from(companies)
        .where(eq(companies.id, id))
        .for('update')
      if (!current) return { kind: 'not_found' as const }
      const { id: _id, ...before } = current
      // กดบันทึกโดยไม่ได้แก้อะไร: ไม่เขียนทับและไม่ลง audit (แบบเดียวกับ updateUser)
      const keys = ['name', 'address', 'lat', 'lng'] as const
      if (keys.every((k) => before[k] === input[k]))
        return { kind: 'ok' as const, company: current }

      const [row] = await tx
        .update(companies)
        .set(input)
        .where(eq(companies.id, id))
        .returning(companyFields)
      await recordAudit(
        tx,
        'company_updated',
        { actorId, targetType: 'company', targetId: id, detail: { before, after: { ...input } } },
        ip
      )
      return { kind: 'ok' as const, company: row! }
    })
  } catch (e) {
    if (isDuplicateCompanyName(e)) return { kind: 'duplicate' }
    throw e
  }
}
