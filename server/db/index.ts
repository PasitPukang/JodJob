import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export type Db = ReturnType<typeof createDb>['db']

// สร้าง client ใหม่ (ใช้ใน seed หรือสคริปต์ที่ต้องปิด connection เอง)
export function createDb(url: string, options: postgres.Options<Record<string, never>> = {}) {
  const client = postgres(url, options)
  const db = drizzle(client, { schema })
  return { db, client }
}

let instance: Db | undefined

// client ตัวเดียวของ Nitro server สร้างตอนเรียกใช้ครั้งแรก เพื่อให้ build ได้โดยไม่ต้องมี DATABASE_URL
export function useDb(): Db {
  if (!instance) {
    const url = process.env.DATABASE_URL
    if (!url) {
      throw new Error('DATABASE_URL is not set')
    }
    instance = createDb(url, { max: 10, connect_timeout: 5 }).db
  }
  return instance
}

export { schema }
