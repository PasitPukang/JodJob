import { createError, setResponseHeader, type H3Event } from 'h3'

// จำกัดจำนวนครั้งต่อ key แบบ sliding window ในหน่วยความจำ (QA-2) ไม่ต่อฐานข้อมูล
// shortcut: นับแยกต่อ process ถ้ารันหลาย instance ต้องย้ายไปเก็บที่ร่วมกัน (เช่น Redis หรือตารางใน DB)

export interface RateLimitOptions {
  limit: number
  windowMs: number
  // จำนวน key สูงสุดที่เก็บ เกินแล้วล้าง key ที่หมดอายุก่อน ยังเกินค่อยทิ้ง key ที่ไม่ถูกใช้นานสุด
  maxKeys?: number
  now?: () => number
}

export class RateLimiter {
  private readonly hits = new Map<string, number[]>()
  private readonly limit: number
  private readonly windowMs: number
  private readonly maxKeys: number
  private readonly now: () => number

  constructor({ limit, windowMs, maxKeys = 10_000, now = Date.now }: RateLimitOptions) {
    this.limit = limit
    this.windowMs = windowMs
    this.maxKeys = maxKeys
    this.now = now
  }

  // นับ 1 ครั้งแล้วคืน 0 ถ้ายังไม่เกิน ถ้าเกินคืนวินาทีที่ต้องรอ (อย่างน้อย 1) และไม่นับครั้งที่ถูกปฏิเสธ
  hit(key: string): number {
    const now = this.now()
    const times = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs)
    if (times.length >= this.limit) {
      this.hits.set(key, times)
      return Math.max(1, Math.ceil((times[0]! + this.windowMs - now) / 1000))
    }
    times.push(now)
    // ลบแล้วใส่ใหม่ให้ key นี้ไปอยู่ท้าย Map (ลำดับใน Map = ใช้ล่าสุดอยู่ท้าย)
    this.hits.delete(key)
    this.hits.set(key, times)
    if (this.hits.size > this.maxKeys) this.evict(now)
    return 0
  }

  get size(): number {
    return this.hits.size
  }

  private evict(now: number): void {
    for (const [key, times] of this.hits) {
      if (times[times.length - 1]! <= now - this.windowMs) this.hits.delete(key)
    }
    for (const key of this.hits.keys()) {
      if (this.hits.size <= this.maxKeys) break
      this.hits.delete(key)
    }
  }
}

// login: 20 ครั้ง/นาทีต่อ IP และ 20 ครั้ง/นาทีต่ออีเมล (นับทุกครั้งที่ลอง ไม่ว่าถูกหรือผิด)
// ต่ออีเมลตั้งเท่ากับเพดาน maxFailedAttempts (20) และช่วงเวลาเท่าค่าต่ำสุดของ lockMinutes (1 นาที)
// คนอื่นจึงกันเจ้าของบัญชีออกด้วยด่านนี้ได้ไม่เร็วและไม่นานกว่าการล็อกบัญชีใน DB
export const loginIpLimiter = new RateLimiter({ limit: 20, windowMs: 60_000 })
export const loginEmailLimiter = new RateLimiter({ limit: 20, windowMs: 60_000 })
// เปลี่ยนรหัส: 10 ครั้ง/นาทีต่อผู้ใช้ (กัน argon2 ถูกเรียกรัวจาก cookie เดียว)
export const passwordChangeLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 })

export const rateLimitedMessage = (seconds: number) => `ลองบ่อยเกินไป กรุณารอ ${seconds} วินาทีแล้วลองใหม่`

// นับ 1 ครั้ง ถ้าเกินตอบ 429 + Retry-After (วินาที)
export function enforceRateLimit(event: H3Event, limiter: RateLimiter, key: string): void {
  const wait = limiter.hit(key)
  if (wait === 0) return
  setResponseHeader(event, 'Retry-After', wait)
  throw createError({
    statusCode: 429,
    message: rateLimitedMessage(wait),
    data: { retryAfterSeconds: wait }
  })
}
