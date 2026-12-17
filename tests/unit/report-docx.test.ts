import { existsSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { buildReportDocx, cleanText, exportFilename } from '../../server/services/report-docx'
import {
  createPdfLimiter,
  createSofficeConverter,
  PdfBusyError,
  PdfConvertError,
  PdfTimeoutError,
  PdfUnavailableError,
  type ExecFileLike
} from '../../server/services/report-pdf'
import type { ReportBook } from '../../shared/schemas/report'

// unzip ขั้นต่ำ: อ่าน central directory แล้ว inflate (docx ใช้ stored หรือ deflate)
function unzip(buf: Buffer): Map<string, string> {
  const files = new Map<string, string>()
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  expect(eocd).toBeGreaterThan(0)
  let p = buf.readUInt32LE(eocd + 16)
  const count = buf.readUInt16LE(eocd + 10)
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50)
    const method = buf.readUInt16LE(p + 10)
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(start, start + size)
    files.set(name, (method === 8 ? inflateRawSync(raw) : raw).toString('utf8'))
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

const report: ReportBook = {
  id: 'r1',
  version: 3,
  status: 'draft',
  editable: true,
  updatedAt: '2026-12-01T00:00:00.000Z',
  acknowledgement: 'ขอขอบคุณพี่เลี้ยง\u0007ทุกท่าน\n\nย่อหน้าที่สอง <b>&"',
  conclusion: 'สรุปผู้ใหญ่ ปั่นจักรยาน ก๋วยเตี๋ยว￾\uD800',
  cover: {
    studentName: 'สมชาย ใจดี',
    studentCode: '6501<x>"\r\nX-Evil: 1',
    position: 'นักพัฒนาซอฟต์แวร์',
    cohortName: 'รุ่น 1/2569',
    startDate: '2026-11-02',
    endDate: '2027-02-26',
    facultyName: 'คณะวิทยาศาสตร์',
    departmentName: 'ภาควิชาคอมพิวเตอร์',
    advisorName: 'อ.สมศรี',
    company: { name: 'บริษัท ตัวอย่าง จำกัด', address: 'กรุงเทพฯ' }
  },
  latestReview: null,
  totalHours: 16,
  totalLogs: 2,
  weeks: [
    {
      weekNumber: 1,
      weekStart: '2026-11-02',
      weekEnd: '2026-11-08',
      totalHours: 16,
      entries: [
        {
          workDate: '2026-11-02',
          hours: 8,
          did: 'ติดตั้งเครื่อง\u0000มือ',
          learned: null,
          problem: null,
          isHighlight: true,
          tags: ['Vue'],
          attachments: []
        }
      ]
    }
  ],
  skills: [{ tag: 'ฐานข้อมูล', hours: 16, count: 2 }],
  appendix: [
    {
      workDate: '2026-11-02',
      hours: 8,
      did: 'ทำหน้าฟอร์มงานเด่น',
      learned: null,
      problem: null,
      tags: [],
      images: [],
      attachments: []
    }
  ]
}

describe('RPT-2 แม่แบบ .docx', () => {
  it('เป็น zip ที่มี document.xml ภาษาไทย ฟอนต์ TH Sarabun New ช่อง cs และไม่มี control char', async () => {
    const buf = await buildReportDocx(report)
    expect(buf.subarray(0, 2).toString()).toBe('PK')
    const files = unzip(buf)
    const doc = files.get('word/document.xml')!
    expect(doc).toBeTruthy()
    for (const s of [
      'รายงานการฝึกงาน',
      'สมชาย ใจดี',
      'คณะวิทยาศาสตร์',
      'บริษัท ตัวอย่าง จำกัด',
      'อาจารย์ที่ปรึกษา อ.สมศรี',
      'ขอขอบคุณพี่เลี้ยงทุกท่าน',
      'ติดตั้งเครื่องมือ',
      'สรุปผู้ใหญ่ ปั่นจักรยาน ก๋วยเตี๋ยว',
      'ฐานข้อมูล',
      'ทำหน้าฟอร์มงานเด่น',
      'พ.ย. 2569' // พ.ศ.
    ]) {
      expect(doc).toContain(s)
    }
    expect(doc).toContain('w:cs="TH Sarabun New"')
    expect(doc).toContain('<w:szCs w:val="48"/>') // ชื่อเล่มบนปก 24pt ทั้ง sz และ szCs
    // ขนาด complex script ใน style: เนื้อหา 16pt, หัวข้อ 20/18pt
    const styles = files.get('word/styles.xml')!
    expect(styles).toContain('w:cs="TH Sarabun New"')
    for (const half of [32, 40, 36]) expect(styles).toContain(`<w:szCs w:val="${half}"/>`)
    expect(doc).toContain('w:top="2160"') // ขอบบน 1.5 นิ้ว
    expect(doc).toContain('w:right="1440"') // ขอบขวา 1 นิ้ว
    expect(doc).toContain('&lt;b&gt;&amp;') // ข้อความผู้ใช้ถูก escape ไม่กลายเป็น XML
    expect(doc).toContain('w:gridCol') // ตารางกำหนดความกว้างคอลัมน์
    expect(doc).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/) // eslint-disable-line no-control-regex
    // เลขหน้าอยู่ใน footer ชิดขวา
    const footers = [...files].filter(([n]) => n.startsWith('word/footer')).map(([, x]) => x)
    expect(footers.some((f) => f.includes('PAGE') && f.includes('w:val="right"'))).toBe(true)
  })

  it('เล่มว่าง (ไม่มีบันทึก สกิล งานเด่น ข้อความ) ยังสร้างไฟล์ได้', async () => {
    const empty: ReportBook = {
      ...report,
      acknowledgement: '',
      conclusion: '',
      weeks: [],
      skills: [],
      appendix: [],
      cover: { ...report.cover, company: null, advisorName: null, position: null }
    }
    const doc = unzip(await buildReportDocx(empty)).get('word/document.xml')!
    expect(doc).toContain('ยังไม่มีบันทึก')
    expect(doc).not.toContain('w:gridCol')
  })

  it('cleanText ตัดอักขระที่ XML 1.0 ไม่รับ แต่เก็บไทย อีโมจิ tab และขึ้นบรรทัด', () => {
    expect(cleanText('ก\u0000ข\u0008\u000Bค￿\uD800ง\r\n😀\t')).toBe('กขคง\n😀\t')
    expect(cleanText(null)).toBe('')
  })

  it('ชื่อไฟล์เป็น ASCII ปลอดภัยสำหรับ header เสมอ', () => {
    expect(exportFilename(report, 'docx')).toBe('report-6501xX-Evil1-v3.docx')
    expect(
      exportFilename({ ...report, cover: { ...report.cover, studentCode: 'สมชาย' } }, 'pdf')
    ).toBe('report-student-v3.pdf')
  })
})

describe('RPT-2 exportReport', () => {
  it('ไม่มีเล่ม: คืน null ไม่เขียน audit และไม่แปลง PDF', async () => {
    vi.resetModules()
    vi.doMock('../../server/services/reports', () => ({ getReport: async () => null }))
    const mod = await import('../../server/services/report-docx')
    const insert = vi.fn()
    const toPdf = vi.fn()
    expect(await mod.exportReport({ insert } as never, 's1', 'u1', 'pdf', null, toPdf)).toBeNull()
    expect(insert).not.toHaveBeenCalled()
    expect(toPdf).not.toHaveBeenCalled()
    vi.doUnmock('../../server/services/reports')
  })

  it('PDF: แปลงจาก docx ตัวเดียวกันแล้วเขียน audit report_exported 1 แถว', async () => {
    vi.resetModules()
    vi.doMock('../../server/services/reports', () => ({ getReport: async () => report }))
    const mod = await import('../../server/services/report-docx')
    const values = vi.fn(async () => {})
    const insert = vi.fn(() => ({ values }))
    const toPdf = vi.fn(async (d: Buffer) => {
      expect(d.subarray(0, 2).toString()).toBe('PK')
      return Buffer.from('%PDF-1.7')
    })
    const out = await mod.exportReport({ insert } as never, 's1', 'u1', 'pdf', '1.2.3.4', toPdf)
    expect(out).toMatchObject({
      filename: 'report-6501xX-Evil1-v3.pdf',
      contentType: 'application/pdf'
    })
    expect(out!.data.toString()).toBe('%PDF-1.7')
    expect(values).toHaveBeenCalledTimes(1)
    expect(values.mock.calls[0]![0]).toMatchObject({
      action: 'report_exported',
      targetId: 'r1',
      detail: { format: 'pdf', version: 3 }
    })
    vi.doUnmock('../../server/services/reports')
  })

  it('PDF แปลงไม่สำเร็จ: ไม่เขียน audit', async () => {
    vi.resetModules()
    vi.doMock('../../server/services/reports', () => ({ getReport: async () => report }))
    const mod = await import('../../server/services/report-docx')
    const insert = vi.fn()
    const toPdf = async () => {
      throw new PdfUnavailableError('x')
    }
    await expect(
      mod.exportReport({ insert } as never, 's1', 'u1', 'pdf', null, toPdf)
    ).rejects.toThrow()
    expect(insert).not.toHaveBeenCalled()
    vi.doUnmock('../../server/services/reports')
  })
})

// ตัวแปลงปลอม: จำ args ไว้ แล้วทำตาม behavior ที่ให้มา
function fakeRun(
  behave: (args: string[], cb: (e: (Error & { code?: unknown }) | null) => void) => void
) {
  const calls: { file: string; args: string[]; env?: NodeJS.ProcessEnv }[] = []
  const kill = vi.fn(() => true)
  const run: ExecFileLike = (file, args, options, cb) => {
    calls.push({ file, args, env: options.env })
    setTimeout(() => behave(args, cb), 0)
    return { kill }
  }
  return { run, calls, kill }
}

const outdirOf = (args: string[]) => args[args.indexOf('--outdir') + 1]!

describe('RPT-2 ตัวแปลง PDF (LibreOffice)', () => {
  it('เรียก soffice ด้วย args คงที่ profile แยกต่อคำขอ แล้วลบโฟลเดอร์ชั่วคราว', async () => {
    const { writeFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const { run, calls } = fakeRun((args, cb) => {
      void writeFile(join(outdirOf(args), 'report.pdf'), '%PDF-ok').then(() => cb(null))
    })
    const convert = createSofficeConverter({ binary: '/usr/bin/soffice', run })
    expect((await convert(Buffer.from('PK'))).toString()).toBe('%PDF-ok')
    const { file, args, env } = calls[0]!
    expect(file).toBe('/usr/bin/soffice')
    expect(args.slice(0, 4)).toEqual(['--headless', '--norestore', '--nolockcheck', '--nodefault'])
    expect(args[4]).toMatch(/^-env:UserInstallation=file:\/\/.*jodjob-pdf-/)
    expect(args.slice(5, 8)).toEqual(['--convert-to', 'pdf', '--outdir'])
    expect(args.at(-1)).toBe(join(outdirOf(args), 'report.docx'))
    expect(env?.HOME).toBe(outdirOf(args))
    expect(existsSync(outdirOf(args))).toBe(false)
  })

  it('ไม่มี soffice (ENOENT) → PdfUnavailableError และลบโฟลเดอร์', async () => {
    const { run, calls } = fakeRun((_a, cb) =>
      cb(Object.assign(new Error('spawn'), { code: 'ENOENT' }))
    )
    await expect(createSofficeConverter({ run })(Buffer.from('PK'))).rejects.toBeInstanceOf(
      PdfUnavailableError
    )
    expect(calls[0]!.file).toBe('soffice')
    expect(existsSync(outdirOf(calls[0]!.args))).toBe(false)
  })

  it('spawn จริงกับคำสั่งที่ไม่มีในเครื่อง → PdfUnavailableError (เครื่อง dev ไม่มี LibreOffice)', async () => {
    await expect(
      createSofficeConverter({ binary: 'jodjob-no-such-soffice' })(Buffer.from('PK'))
    ).rejects.toBeInstanceOf(PdfUnavailableError)
  })

  it('soffice ไม่ยอมจบ → kill, PdfTimeoutError และลบโฟลเดอร์', async () => {
    const { run, calls, kill } = fakeRun(() => {}) // ไม่เรียก callback เลย
    await expect(
      createSofficeConverter({ run, timeoutMs: 30 })(Buffer.from('PK'))
    ).rejects.toBeInstanceOf(PdfTimeoutError)
    expect(kill).toHaveBeenCalledWith('SIGKILL')
    expect(existsSync(outdirOf(calls[0]!.args))).toBe(false)
  })

  it('จบแต่ไม่มีไฟล์ หรือไฟล์ใหญ่เกิน → PdfConvertError', async () => {
    const { writeFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const none = fakeRun((_a, cb) => cb(null))
    await expect(
      createSofficeConverter({ run: none.run })(Buffer.from('PK'))
    ).rejects.toBeInstanceOf(PdfConvertError)
    const big = fakeRun((args, cb) => {
      void writeFile(join(outdirOf(args), 'report.pdf'), 'x'.repeat(100)).then(() => cb(null))
    })
    await expect(
      createSofficeConverter({ run: big.run, maxBytes: 10 })(Buffer.from('PK'))
    ).rejects.toBeInstanceOf(PdfConvertError)
    expect(existsSync(outdirOf(big.calls[0]!.args))).toBe(false)
  })
})

describe('RPT-2 จำกัดงาน PDF พร้อมกัน', () => {
  it('คนเดิมซ้ำ = student, เกิน 2 งาน = global, เสร็จแล้วปล่อยช่อง (รวมกรณี error)', async () => {
    const limit = createPdfLimiter(2)
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const a = limit('s1', () => gate.then(() => 'a'))
    const b = limit('s2', () => gate.then(() => 'b'))
    await expect(limit('s1', async () => 'x')).rejects.toMatchObject({ scope: 'student' })
    await expect(limit('s3', async () => 'x')).rejects.toBeInstanceOf(PdfBusyError)
    await expect(limit('s3', async () => 'x')).rejects.toMatchObject({ scope: 'global' })
    release()
    expect(await Promise.all([a, b])).toEqual(['a', 'b'])
    await expect(
      limit('s1', async () => {
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    expect(await limit('s1', async () => 'ok')).toBe('ok')
  })
})
