import { createError, isError } from 'h3'

interface PgErrorLike {
  name?: unknown
  code?: unknown
  constraint_name?: unknown
  cause?: PgErrorLike
}

const text = (v: unknown) => (typeof v === 'string' ? v : undefined)

// error ดิบของ drizzle (DrizzleQueryError) มีข้อความ query และ params (เช่น password hash)
// จึง log แค่ชื่อ error, SQLSTATE และชื่อ constraint แล้วตอบ 500 ข้อความกลาง ๆ
// H3Error ที่โยนเองตั้งใจอยู่แล้ว ไม่มี params จึงโยนต่อตามเดิม
export function failWithoutParams(e: unknown, label: string, message: string): never {
  if (isError(e)) throw e
  const err = (e ?? {}) as PgErrorLike
  console.error(label, {
    name: text(err.name),
    code: text(err.cause?.code) ?? text(err.code) ?? 'unknown',
    constraint: text(err.cause?.constraint_name) ?? text(err.constraint_name)
  })
  throw createError({ statusCode: 500, message })
}
