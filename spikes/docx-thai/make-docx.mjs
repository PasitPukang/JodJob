// S0-6: ทดลองสร้างไฟล์ .docx ภาษาไทย 1 หน้า เพื่อเช็กว่าสระ วรรณยุกต์ และฟอนต์ไม่เพี้ยน
// วิธีใช้: npm install แล้ว node make-docx.mjs → ได้ไฟล์ out/thai-test.docx
import { writeFileSync, mkdirSync } from 'node:fs'
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, Footer, PageNumber, convertInchesToTwip
} from 'docx'

const FONT = 'TH Sarabun New' // ฟอนต์ที่คณะส่วนใหญ่กำหนด
// ภาษาไทยใน Word เป็น complex script ต้องตั้งฟอนต์ช่อง cs และขนาด szCs ด้วย ไม่งั้นตัวไทยจะใช้ฟอนต์/ขนาดอื่น
const font = { ascii: FONT, hAnsi: FONT, cs: FONT, eastAsia: FONT }
const lang = { value: 'th-TH', bidirectional: 'th-TH' }
const pt = (n) => n * 2 // docx ใช้หน่วย half-point

const p = (text, opts = {}) =>
  new Paragraph({ ...opts, children: [new TextRun({ text, font, language: lang, ...(opts.run || {}) })] })

// ความกว้างที่พิมพ์ได้ของ A4 หลังหักขอบ = 8.27 - 2.5 = 5.77 นิ้ว
const COLS = [0.15, 0.65, 0.2].map((r) => Math.round(convertInchesToTwip(5.77) * r))
const cell = (text, i, bold = false) =>
  new TableCell({ width: { size: COLS[i], type: WidthType.DXA }, children: [p(text, { run: { bold } })] })
const row = (cells, bold = false, header = false) =>
  new TableRow({ tableHeader: header, children: cells.map((t, i) => cell(t, i, bold)) })

const doc = new Document({
  styles: {
    default: {
      document: { run: { font, size: pt(16), sizeComplexScript: pt(16), language: lang } }
    },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font, bold: true, boldComplexScript: true, size: pt(20), sizeComplexScript: pt(20) },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 240 } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font, bold: true, boldComplexScript: true, size: pt(18), sizeComplexScript: pt(18) },
        paragraph: { spacing: { before: 240, after: 120 } } }
    ]
  },
  sections: [{
    properties: {
      page: {
        // ระยะขอบแบบรายงานไทยทั่วไป: บน/ซ้าย 1.5 นิ้ว ล่าง/ขวา 1 นิ้ว (แก้ตามแบบฟอร์มคณะ)
        margin: {
          top: convertInchesToTwip(1.5), left: convertInchesToTwip(1.5),
          bottom: convertInchesToTwip(1), right: convertInchesToTwip(1)
        }
      }
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT], font })] })]
      })
    },
    children: [
      p('บทที่ 1 รายละเอียดการฝึกงาน', { heading: HeadingLevel.HEADING_1 }),
      p('1.1 ข้อมูลสถานประกอบการ', { heading: HeadingLevel.HEADING_2 }),
      p('นักศึกษาได้เข้ารับการฝึกงานในตำแหน่งนักพัฒนาซอฟต์แวร์ ฝ่ายพัฒนาระบบ ตั้งแต่วันที่ ๑ พฤศจิกายน ถึง ๒๘ กุมภาพันธ์ ระยะเวลาประมาณ 4 เดือน รวม 480 ชั่วโมง', {
        alignment: AlignmentType.THAI_DISTRIBUTE, indent: { firstLine: convertInchesToTwip(0.5) }
      }),
      p('1.2 คำทดสอบสระและวรรณยุกต์ซ้อน', { heading: HeadingLevel.HEADING_2 }),
      p('ผู้ใหญ่ ปั่นจักรยาน กรุ๊ปเลือด ปั๊มน้ำ ก๋วยเตี๋ยว ฟื้นฟู ญาติ ฐานข้อมูล ฎีกา ปฏิบัติ ฤๅษี ฦๅ ศึกษา เปลี่ยนแปลง ปู่ย่า ป้ายี่ห้อ จั๊กจั่น ตั๋วรถไฟ'),
      p('ตัวเลขไทยและอารบิก: ๐๑๒๓๔๕๖๗๘๙ / 0123456789 / ภาษาอังกฤษปน: Nuxt 4, PostgreSQL, Zod'),
      p('1.3 งานที่ได้รับมอบหมายรายสัปดาห์', { heading: HeadingLevel.HEADING_2 }),
      new Table({
        width: { size: COLS.reduce((a, b) => a + b), type: WidthType.DXA },
        columnWidths: COLS,
        rows: [
          row(['สัปดาห์', 'งานที่ทำ', 'ชั่วโมง'], true, true),
          row(['1', 'ศึกษา Vue 3 และ Nuxt 4 ตั้งค่าเครื่องพัฒนา', '40']),
          row(['2', 'พัฒนาหน้าฟอร์มด้วย Nuxt UI และตรวจข้อมูลด้วย Zod', '40']),
          row(['3', 'เรียก REST API แสดงข้อมูลบนแผนที่ ArcGIS', '40'])
        ]
      })
    ]
  }]
})

mkdirSync('out', { recursive: true })
writeFileSync('out/thai-test.docx', await Packer.toBuffer(doc))
console.log('สร้าง out/thai-test.docx แล้ว')
