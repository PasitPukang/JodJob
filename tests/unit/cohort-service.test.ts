import { describe, expect, it } from 'vitest'
import { COHORT_NAME_UNIQUE, isDuplicateCohortName } from '../../server/services/cohorts'

describe('isDuplicateCohortName (ADM-2)', () => {
  it('unique ของชื่อรุ่น ทั้งที่ error ตรงๆ และที่ drizzle ห่อไว้ใน cause = ซ้ำ', () => {
    const pg = { code: '23505', constraint_name: COHORT_NAME_UNIQUE }
    expect(isDuplicateCohortName(pg)).toBe(true)
    expect(isDuplicateCohortName({ cause: pg })).toBe(true)
    expect(
      isDuplicateCohortName({ cause: { code: '23505', constraint: COHORT_NAME_UNIQUE } })
    ).toBe(true)
  })

  it('23505 จาก constraint อื่น หรือ error อื่น ไม่ใช่ชื่อซ้ำ (ต้องโยนต่อ)', () => {
    expect(isDuplicateCohortName({ code: '23505', constraint_name: 'users_email_unique' })).toBe(
      false
    )
    expect(isDuplicateCohortName({ cause: { code: '23505' } })).toBe(false)
    expect(isDuplicateCohortName({ code: '23503', constraint_name: COHORT_NAME_UNIQUE })).toBe(
      false
    )
    expect(isDuplicateCohortName(new Error('boom'))).toBe(false)
    expect(isDuplicateCohortName(null)).toBe(false)
    expect(isDuplicateCohortName(undefined)).toBe(false)
  })
})
