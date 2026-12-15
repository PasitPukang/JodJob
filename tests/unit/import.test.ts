import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_ROWS } from '../../shared/schemas/import'
import { generatePassword, parseImport } from '../../server/services/import'

const header = 'email,name,student_code,cohort'

describe('parseImport', () => {
  it('รับไฟล์ที่ถูกต้อง แปลงอีเมลเป็นตัวพิมพ์เล็ก ตัดช่องว่าง และรับ BOM', () => {
    const r = parseImport(`\uFEFF${header}\n A@Test.com , สมชาย ,6501,2/2569\n`)
    expect(r).toEqual({
      kind: 'parsed',
      errors: [],
      rows: [
        {
          row: 2,
          data: { email: 'a@test.com', name: 'สมชาย', studentCode: '6501', cohort: '2/2569' }
        }
      ]
    })
  })

  it('สลับลำดับคอลัมน์ได้ และรับค่าในเครื่องหมายคำพูดที่มีเครื่องหมายจุลภาคกับขึ้นบรรทัดใหม่', () => {
    const r = parseImport('cohort,student_code,name,email\n2/2569,6501,"นาย, ก\nข",a@test.com')
    expect(r.kind === 'parsed' && r.rows[0]?.data.name).toBe('นาย, ก\nข')
  })

  it('เลขแถวนับตามไฟล์ แม้มีบรรทัดว่างคั่น และรายงานทุกแถวที่ผิดพร้อมเหตุผล', () => {
    const r = parseImport(
      [
        header,
        'ok@test.com,ก,1,r',
        '',
        'not-email,ข,2,r',
        'b@test.com,,3,r',
        'c@test.com,ค,4'
      ].join('\n')
    )
    expect(r.kind).toBe('parsed')
    if (r.kind !== 'parsed') return
    expect(r.rows.map((x) => x.row)).toEqual([2])
    expect(r.errors).toEqual([
      { row: 4, message: 'email: รูปแบบอีเมลไม่ถูกต้อง' },
      { row: 5, message: 'name: ต้องกรอกชื่อ' },
      { row: 6, message: 'มี 3 คอลัมน์ ต้องมี 4 คอลัมน์' }
    ])
  })

  it('แถวเดียวผิดหลายช่อง รวมเหตุผลในรายการเดียว', () => {
    const r = parseImport(`${header}\nx,${'ก'.repeat(201)},2,r`)
    expect(r.kind === 'parsed' && r.errors).toHaveLength(1)
    expect(r.kind === 'parsed' && r.errors[0]?.message).toContain('email:')
    expect(r.kind === 'parsed' && r.errors[0]?.message).toContain('name:')
  })

  it('หัวตารางผิด ขาดคอลัมน์ หรือมีคอลัมน์เกิน = fatal', () => {
    for (const bad of [
      'email,name,cohort\na,b,c',
      `${header},password\na,b,c,d,e`,
      'email,email,name,cohort\na,b,c,d',
      ''
    ]) {
      expect(parseImport(bad).kind).toBe('fatal')
    }
  })

  it('ไม่มีข้อมูล หรือเกินจำนวนแถวสูงสุด = fatal', () => {
    expect(parseImport(`${header}\n\n`)).toMatchObject({ kind: 'fatal' })
    const many = Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `a${i}@t.com,n,${i},r`)
    expect(parseImport([header, ...many].join('\n'))).toMatchObject({ kind: 'fatal' })
    expect(parseImport([header, ...many.slice(1)].join('\n')).kind).toBe('parsed')
  })

  it('เครื่องหมายคำพูดไม่ครบคู่ = รายงานเป็นแถวผิด ไม่บันทึกแถวไหน', () => {
    const r = parseImport(`${header}\na@t.com,"ก,1,r\nb@t.com,ข,2,r`)
    expect(r.kind === 'parsed' && r.rows).toEqual([])
    expect(r.kind === 'parsed' && r.errors.length).toBeGreaterThan(0)
  })

  it('error ของเครื่องหมายคำพูดแยกตามชนิด ไม่ใช้ข้อความเดียวทุกกรณี', () => {
    const messages = (csv: string) => {
      const r = parseImport(`${header}\n${csv}`)
      return r.kind === 'parsed' ? r.errors.map((e) => e.message) : []
    }
    const unclosed = messages('a@t.com,"ก,1,r')
    const misplaced = messages('a@t.com,"ก"x,1,r')
    expect(unclosed.join()).toContain('ไม่มีเครื่องหมายปิด')
    expect(misplaced.join()).toContain('ผิดตำแหน่ง')
  })
})

describe('generatePassword', () => {
  it('ยาว 12 ตัว ใช้เฉพาะตัวอักษรที่ไม่สับสน และไม่ซ้ำกัน', () => {
    const list = Array.from({ length: 50 }, () => generatePassword())
    for (const p of list) expect(p).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/)
    expect(new Set(list).size).toBe(50)
  })
})
