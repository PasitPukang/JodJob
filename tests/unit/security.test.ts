// QA-2: rate limit, security header, error ที่ไม่ปล่อย params และตัวอ้างอิง session (ไม่ต่อฐานข้อมูล)
import { createError, createEvent } from 'h3'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionRef } from '../../server/services/auth'
import { failWithoutParams } from '../../server/services/db-errors'
import {
  RateLimiter,
  enforceRateLimit,
  loginEmailLimiter,
  loginIpLimiter
} from '../../server/services/rate-limit'
import { securityHeaders } from '../../server/services/security-headers'

function clock(start = 1_000_000) {
  let t = start
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

describe('RateLimiter', () => {
  it('ยอมได้ไม่เกิน limit ในหน้าต่างเวลา ครั้งถัดไปได้วินาทีที่ต้องรอ', () => {
    const c = clock()
    const rl = new RateLimiter({ limit: 3, windowMs: 60_000, now: c.now })
    expect([rl.hit('a'), rl.hit('a'), rl.hit('a')]).toEqual([0, 0, 0])
    expect(rl.hit('a')).toBe(60)
    c.advance(59_500)
    expect(rl.hit('a')).toBe(1) // ปัดขึ้น อย่างน้อย 1 วินาที
  })

  it('sliding window: ครั้งเก่าหมดอายุทีละครั้ง', () => {
    const c = clock()
    const rl = new RateLimiter({ limit: 2, windowMs: 10_000, now: c.now })
    rl.hit('a')
    c.advance(4_000)
    rl.hit('a')
    expect(rl.hit('a')).toBe(6) // รอจนครั้งแรกหลุดหน้าต่าง
    c.advance(6_000)
    expect(rl.hit('a')).toBe(0)
    expect(rl.hit('a')).toBe(4) // ครั้งที่สองยังอยู่อีก 4 วินาที
  })

  it('ครั้งที่ถูกปฏิเสธไม่ถูกนับ (ยิงรัวไม่ยืดเวลารอ)', () => {
    const c = clock()
    const rl = new RateLimiter({ limit: 1, windowMs: 10_000, now: c.now })
    rl.hit('a')
    for (let i = 0; i < 50; i++) rl.hit('a')
    c.advance(10_000)
    expect(rl.hit('a')).toBe(0)
  })

  it('แต่ละ key นับแยกกัน', () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 60_000, now: clock().now })
    expect(rl.hit('1.2.3.4')).toBe(0)
    expect(rl.hit('1.2.3.4')).toBeGreaterThan(0)
    expect(rl.hit('5.6.7.8')).toBe(0)
  })

  it('จำกัดจำนวน key: ล้าง key หมดอายุก่อน แล้วทิ้ง key ที่ไม่ได้ใช้นานสุด', () => {
    const c = clock()
    const rl = new RateLimiter({ limit: 1, windowMs: 1_000, maxKeys: 3, now: c.now })
    rl.hit('old1')
    rl.hit('old2')
    c.advance(2_000)
    rl.hit('a')
    rl.hit('b') // เกิน 3 key: old1 old2 หมดอายุ ถูกล้างทั้งคู่
    expect(rl.size).toBe(2)
    rl.hit('c')
    rl.hit('d') // ยังไม่หมดอายุทุกตัว ทิ้ง a (ใช้นานสุด)
    expect(rl.size).toBe(3)
    expect(rl.hit('a')).toBe(0) // a ถูกทิ้งไปแล้ว นับใหม่
    expect(rl.hit('d')).toBeGreaterThan(0)
  })

  it('ค่าที่ใช้กับ login: ต่ออีเมลไม่ล็อกเร็วกว่าเพดาน maxFailedAttempts (20) ใน 1 นาที', () => {
    expect(loginEmailLimiter).not.toBe(loginIpLimiter)
    const c = clock()
    const rl = new RateLimiter({ limit: 20, windowMs: 60_000, now: c.now })
    for (let i = 0; i < 20; i++) expect(rl.hit('victim@x.test')).toBe(0)
    expect(rl.hit('victim@x.test')).toBe(60)
  })
})

function fakeEvent() {
  const req = new IncomingMessage(new Socket())
  return createEvent(req, new ServerResponse(req))
}

describe('enforceRateLimit', () => {
  it('ยังไม่เกิน: ผ่านและไม่ตั้ง header', () => {
    const event = fakeEvent()
    const rl = new RateLimiter({ limit: 1, windowMs: 60_000, now: clock().now })
    expect(() => enforceRateLimit(event, rl, 'k')).not.toThrow()
    expect(event.node.res.getHeader('retry-after')).toBeUndefined()
  })

  it('เกิน: 429 ข้อความภาษาไทย และ Retry-After เป็นวินาที', () => {
    const event = fakeEvent()
    const rl = new RateLimiter({ limit: 1, windowMs: 60_000, now: clock().now })
    rl.hit('k')
    let error: unknown
    try {
      enforceRateLimit(event, rl, 'k')
    } catch (e) {
      error = e
    }
    expect(error).toMatchObject({ statusCode: 429, data: { retryAfterSeconds: 60 } })
    expect((error as Error).message).toContain('60 วินาที')
    expect(String(event.node.res.getHeader('retry-after'))).toBe('60')
  })
})

describe('securityHeaders', () => {
  it('production: ห้ามฝังใน iframe ทุกแบบ และ header พื้นฐานครบ', () => {
    expect(securityHeaders()).toEqual({
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=()'
    })
  })

  it('ไม่มี script-src (payload ของ Nuxt เป็น inline script) และไม่ปิด geolocation', () => {
    const h = securityHeaders()
    expect(h['Content-Security-Policy']).not.toMatch(/script-src|default-src/)
    expect(h['Permissions-Policy']).not.toContain('geolocation')
  })

  it('dev: ยอมเฉพาะ iframe จาก origin เดียวกัน (Nuxt DevTools)', () => {
    expect(securityHeaders(true)).toMatchObject({
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "frame-ancestors 'self'"
    })
  })
})

describe('failWithoutParams', () => {
  afterEach(() => vi.restoreAllMocks())

  // รูปแบบเดียวกับ DrizzleQueryError: ข้อความมี params และ cause คือ error ของ postgres
  const hashValue = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA'
  const drizzleError = Object.assign(
    new Error(`Failed query: update "users" set "password_hash" = $1\nparams: ${hashValue}`),
    {
      name: 'DrizzleQueryError',
      params: [hashValue],
      cause: Object.assign(new Error('boom'), {
        code: '23514',
        constraint_name: 'users_role_check'
      })
    }
  )

  it('log แค่ชื่อ รหัส และ constraint ไม่มี hash แล้วตอบ 500 ข้อความกลาง ๆ', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    let error: unknown
    try {
      failWithoutParams(drizzleError, 'reset password failed', 'รีเซ็ตรหัสผ่านไม่สำเร็จ')
    } catch (e) {
      error = e
    }
    expect(error).toMatchObject({ statusCode: 500, message: 'รีเซ็ตรหัสผ่านไม่สำเร็จ' })
    expect(JSON.stringify(error)).not.toContain('argon2')
    expect(log).toHaveBeenCalledWith('reset password failed', {
      name: 'DrizzleQueryError',
      code: '23514',
      constraint: 'users_role_check'
    })
    expect(JSON.stringify(log.mock.calls)).not.toContain('argon2')
  })

  it('error ที่ไม่ใช่ object หรือไม่มีรหัส: log unknown', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => failWithoutParams(undefined, 'x', 'ไม่สำเร็จ')).toThrow('ไม่สำเร็จ')
    expect(log).toHaveBeenCalledWith('x', {
      name: undefined,
      code: 'unknown',
      constraint: undefined
    })
  })

  it('H3Error ที่ตั้งใจโยน ส่งต่อเดิมไม่แปลงเป็น 500', () => {
    const original = createError({ statusCode: 409, message: 'ซ้ำ' })
    expect(() => failWithoutParams(original, 'x', 'ไม่สำเร็จ')).toThrow(original)
  })
})

describe('sessionRef', () => {
  it('8 ตัว hex คงที่ต่อ id และไม่มีส่วนใดของ id เดิม', () => {
    const id = '0a1b2c3d-1111-2222-3333-444455556666'
    const ref = sessionRef(id)
    expect(ref).toMatch(/^[0-9a-f]{8}$/)
    expect(sessionRef(id)).toBe(ref)
    expect(id).not.toContain(ref)
    expect(sessionRef('0a1b2c3d-1111-2222-3333-444455556667')).not.toBe(ref)
  })
})
