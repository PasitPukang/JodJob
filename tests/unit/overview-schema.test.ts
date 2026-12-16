import { describe, expect, it } from 'vitest'
import { GROUP_LABEL, OVERVIEW_GROUPS, overviewQuerySchema } from '../../shared/schemas/overview'
import { userListQuerySchema } from '../../shared/schemas/user-admin'

describe('ADM-6 schema ภาพรวม', () => {
  it('ต้องส่ง cohortId เป็น uuid', () => {
    expect(overviewQuerySchema.safeParse({}).success).toBe(false)
    expect(overviewQuerySchema.safeParse({ cohortId: 'x' }).success).toBe(false)
    expect(
      overviewQuerySchema.safeParse({ cohortId: '7d3c1f1e-5a43-4c1a-9a43-0f1d2c3b4a59' }).success
    ).toBe(true)
  })

  it('ตัวกรอง group ในหน้าผู้ใช้รับเฉพาะกลุ่มที่รู้จัก', () => {
    expect(userListQuerySchema.parse({ group: 'missing_logs' }).group).toBe('missing_logs')
    expect(userListQuerySchema.safeParse({ group: 'all' }).success).toBe(false)
  })

  it('ทุกกลุ่มมีป้ายภาษาไทย', () => {
    expect(Object.keys(GROUP_LABEL).sort()).toEqual([...OVERVIEW_GROUPS].sort())
  })
})
