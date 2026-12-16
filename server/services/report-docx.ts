// แม่แบบเล่มรายงาน .docx (RPT-2) สร้างจาก ReportBook ตัวเดียวกับ preview ของ RPT-1
// ข้อความของผู้ใช้เข้าเป็น TextRun ธรรมดาเท่านั้น (docx escape XML ให้) และตัดอักขระที่ XML 1.0 ไม่รับออกก่อน
// รู้จากการทดลอง S0-6 (spikes/docx-thai): ภาษาไทยเป็น complex script ต้องตั้งฟอนต์ cs + sizeComplexScript
// และตารางต้องกำหนด columnWidths เอง ไม่งั้น LibreOffice แบ่งคอลัมน์เท่ากัน
import {
  AlignmentType,
  convertInchesToTwip,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IRunOptions
} from 'docx'
import { setResponseHeaders, type H3Event } from 'h3'
import type { Db } from '../db'
import { formatThaiDate, type ReportBook } from '../../shared/schemas/report'
import { recordAudit } from './audit'
import { getReport } from './reports'

// ค่าทั้งหมดของแม่แบบอยู่ที่นี่ที่เดียว แบบฟอร์มคณะ (issue #1) มาแก้ระยะขอบ/หัวข้อ/ขนาดที่นี่
export const REPORT_DOCX_TEMPLATE = {
  font: 'TH Sarabun New',
  // หน่วย pt
  size: { body: 16, heading1: 20, heading2: 18, title: 24 },
  // A4 (ค่าเริ่มต้นของไลบรารี docx) ระยะขอบเป็นนิ้ว
  pageWidthInch: 8.27,
  marginInch: { top: 1.5, left: 1.5, bottom: 1, right: 1 },
  // สัดส่วนคอลัมน์ตารางทักษะ: ทักษะ / ชั่วโมง / จำนวนบันทึก
  skillColumns: [0.6, 0.2, 0.2],
  heading: {
    title: 'รายงานการฝึกงาน',
    acknowledgement: 'กิตติกรรมประกาศ',
    weeks: 'งานที่ทำรายสัปดาห์',
    skills: 'ทักษะที่ได้',
    conclusion: 'บทสรุป',
    appendix: 'ภาคผนวก งานเด่น'
  }
} as const

const T = REPORT_DOCX_TEMPLATE
const pt = (n: number) => n * 2 // docx ใช้หน่วย half-point
const font = { ascii: T.font, hAnsi: T.font, cs: T.font, eastAsia: T.font }
const language = { value: 'th-TH', bidirectional: 'th-TH' }

// อักขระที่ XML 1.0 ไม่อนุญาต (control char, U+FFFE/FFFF, surrogate เดี่ยว) ทำให้ไฟล์ .docx เสีย
const XML_INVALID = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu
export const cleanText = (s: string | null | undefined): string =>
  (s ?? '').replace(/\r\n?/g, '\n').replace(XML_INVALID, '')

// ข้อความหลายบรรทัด → TextRun ต่อบรรทัด คั่นด้วย line break (ยังอยู่ย่อหน้าเดียวกัน)
function runs(text: string | null | undefined, opts: IRunOptions = {}): TextRun[] {
  return cleanText(text)
    .split('\n')
    .map((line, i) => new TextRun({ ...opts, text: line, font, language, break: i ? 1 : 0 }))
}

const para = (text: string | null | undefined, opts: Omit<IRunOptions, 'text'> = {}) =>
  new Paragraph({ children: runs(text, opts) })

const center = (text: string | null | undefined, opts: Omit<IRunOptions, 'text'> = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, children: runs(text, opts) })

// หัวข้อบทขึ้นหน้าใหม่ทุกบท
const chapter = (text: string) =>
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: runs(text) })
const subheading = (text: string) =>
  new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(text) })
const bullet = (text: string) => new Paragraph({ bullet: { level: 0 }, children: runs(text) })

// ข้อความยาว (กิตติกรรมประกาศ/บทสรุป) แยกย่อหน้าตามบรรทัดว่าง ย่อหน้าแรกเยื้อง 0.5 นิ้ว
function prose(text: string): Paragraph[] {
  const blocks = cleanText(text)
    .split(/\n\s*\n/)
    .filter((b) => b.trim())
  if (!blocks.length) return [new Paragraph({ children: [] })]
  return blocks.map(
    (b) =>
      new Paragraph({
        alignment: AlignmentType.THAI_DISTRIBUTE,
        indent: { firstLine: convertInchesToTwip(0.5) },
        children: runs(b.trim())
      })
  )
}

function coverPage(r: ReportBook): Paragraph[] {
  const c = r.cover
  const out: Paragraph[] = []
  if (c.facultyName) out.push(center(c.facultyName))
  if (c.departmentName) out.push(center(c.departmentName))
  out.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 1200, after: 1200 },
      children: runs(T.heading.title, {
        bold: true,
        boldComplexScript: true,
        size: pt(T.size.title),
        sizeComplexScript: pt(T.size.title)
      })
    }),
    center(`${c.studentName} (${c.studentCode})`, { bold: true, boldComplexScript: true })
  )
  if (c.position) out.push(center(`ตำแหน่ง ${c.position}`))
  if (c.company) {
    out.push(center(c.company.name))
    if (c.company.address) out.push(center(c.company.address))
  }
  if (c.advisorName) out.push(center(`อาจารย์ที่ปรึกษา ${c.advisorName}`))
  out.push(
    center(c.cohortName),
    center(`ระยะเวลาฝึกงาน ${formatThaiDate(c.startDate)} - ${formatThaiDate(c.endDate)}`)
  )
  return out
}

function skillsTable(r: ReportBook): Table {
  const printable = T.pageWidthInch - T.marginInch.left - T.marginInch.right
  const cols = T.skillColumns.map((ratio) => Math.round(convertInchesToTwip(printable) * ratio))
  const row = (cells: string[], header = false) =>
    new TableRow({
      tableHeader: header,
      children: cells.map(
        (text, i) =>
          new TableCell({
            width: { size: cols[i]!, type: WidthType.DXA },
            children: [para(text, header ? { bold: true, boldComplexScript: true } : {})]
          })
      )
    })
  return new Table({
    width: { size: cols.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: cols,
    rows: [
      row(['ทักษะ', 'ชั่วโมง', 'จำนวนบันทึก'], true),
      ...r.skills.map((s) => row([s.tag, String(s.hours), String(s.count)]))
    ]
  })
}

function headingStyle(id: string, name: string, size: number, center = false) {
  return {
    id,
    name,
    basedOn: 'Normal',
    next: 'Normal',
    quickFormat: true,
    run: { font, bold: true, boldComplexScript: true, size: pt(size), sizeComplexScript: pt(size) },
    paragraph: {
      alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: 240, after: 120 }
    }
  }
}

// สร้างเอกสาร (ยังไม่ pack) แยกไว้ให้เทสต์และแม่แบบอื่นใช้ต่อได้
export function buildReportDocument(r: ReportBook): Document {
  const children: (Paragraph | Table)[] = [...coverPage(r)]

  children.push(chapter(T.heading.acknowledgement), ...prose(r.acknowledgement))

  children.push(chapter(T.heading.weeks), para(`รวม ${r.totalHours} ชั่วโมง จาก ${r.totalLogs} บันทึก`))
  if (!r.weeks.length) children.push(para('ยังไม่มีบันทึก'))
  for (const w of r.weeks) {
    children.push(
      subheading(
        `สัปดาห์ที่ ${w.weekNumber} (${formatThaiDate(w.weekStart)} - ${formatThaiDate(w.weekEnd)}) รวม ${w.totalHours} ชั่วโมง`
      ),
      ...w.entries.map((e) => bullet(`${formatThaiDate(e.workDate)} ${e.did}`))
    )
  }

  children.push(chapter(T.heading.skills))
  children.push(r.skills.length ? skillsTable(r) : para('ยังไม่มีแท็กทักษะ'))

  children.push(chapter(T.heading.conclusion), ...prose(r.conclusion))

  // shortcut: ภาคผนวกเป็นข้อความ (วันที่ + งาน) ยังไม่ใส่รูป ทำเพิ่มในสตอรี่ถัดไป
  children.push(chapter(T.heading.appendix))
  if (!r.appendix.length) children.push(para('ไม่มีงานเด่น'))
  for (const h of r.appendix) children.push(bullet(`${formatThaiDate(h.workDate)} ${h.did}`))

  const pageNumber = new Paragraph({
    alignment: AlignmentType.RIGHT,
    children: [new TextRun({ children: [PageNumber.CURRENT], font, language })]
  })

  return new Document({
    creator: 'JodJob',
    title: T.heading.title,
    styles: {
      default: {
        document: {
          run: { font, size: pt(T.size.body), sizeComplexScript: pt(T.size.body), language }
        }
      },
      paragraphStyles: [
        headingStyle('Heading1', 'Heading 1', T.size.heading1, true),
        headingStyle('Heading2', 'Heading 2', T.size.heading2)
      ]
    },
    sections: [
      {
        properties: {
          // หน้าปกไม่มีเลขหน้า
          titlePage: true,
          page: {
            margin: {
              top: convertInchesToTwip(T.marginInch.top),
              left: convertInchesToTwip(T.marginInch.left),
              bottom: convertInchesToTwip(T.marginInch.bottom),
              right: convertInchesToTwip(T.marginInch.right)
            }
          }
        },
        footers: {
          first: new Footer({ children: [new Paragraph({ children: [] })] }),
          default: new Footer({ children: [pageNumber] })
        },
        children
      }
    ]
  })
}

export const buildReportDocx = (r: ReportBook): Promise<Buffer> =>
  Packer.toBuffer(buildReportDocument(r))

// ชื่อไฟล์ ASCII ล้วน (ไม่เอาข้อความผู้ใช้ดิบใส่ header) เช่น report-6501234-v2.docx
export function exportFilename(r: Pick<ReportBook, 'version' | 'cover'>, ext: 'docx' | 'pdf') {
  const code = r.cover.studentCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'student'
  return `report-${code}-v${r.version}.${ext}`
}

export type ExportFormat = 'docx' | 'pdf'

export interface ExportedReport {
  data: Buffer
  filename: string
  contentType: string
}

export const EXPORT_CONTENT_TYPE: Record<ExportFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf'
}

/**
 * export ฉบับล่าสุดของนักศึกษาคนนี้เท่านั้น (studentId มาจาก session) null = ยังไม่มีเล่ม
 * PDF แปลงจาก .docx ตัวเดียวกันผ่าน toPdf (ฉีดเข้ามา เทสต์ stub ได้) audit 1 แถวเมื่อสำเร็จ
 */
export async function exportReport(
  db: Db,
  studentId: string,
  actorId: string,
  format: ExportFormat,
  ip: string | null,
  toPdf?: (docx: Buffer) => Promise<Buffer>
): Promise<ExportedReport | null> {
  const report = await getReport(db, studentId)
  if (!report) return null
  const docx = await buildReportDocx(report)
  let data = docx
  if (format === 'pdf') {
    if (!toPdf) throw new Error('pdf converter required')
    data = await toPdf(docx)
  }
  await recordAudit(
    db,
    'report_exported',
    {
      actorId,
      targetType: 'report',
      targetId: report.id,
      detail: { format, version: report.version }
    },
    ip
  )
  return {
    data,
    filename: exportFilename(report, format),
    contentType: EXPORT_CONTENT_TYPE[format]
  }
}

// ชื่อไฟล์มาจาก exportFilename() (ASCII ล้วน) จึงใส่ใน header ได้ตรงๆ
export function sendExport(event: H3Event, file: ExportedReport): Buffer {
  setResponseHeaders(event, {
    'Content-Type': file.contentType,
    'Content-Disposition': `attachment; filename="${file.filename}"`,
    'Content-Length': String(file.data.length),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  return file.data
}
