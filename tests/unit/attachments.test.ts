import { describe, expect, it } from 'vitest'
import { detectFileType } from '../../server/services/attachments'
import { ATTACHMENT_TYPE_OPTIONS } from '../../shared/schemas/settings'

const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)])
const detect = (b: Uint8Array) => detectFileType(b, ATTACHMENT_TYPE_OPTIONS)
const pdf = new TextEncoder().encode('%PDF-1.7\n')
const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

describe('detectFileType ตรวจชนิดไฟล์จาก magic bytes', () => {
  it('รู้จัก PNG, JPEG, WebP และ PDF', () => {
    expect(detect(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe('image/png')
    expect(detect(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe('image/jpeg')
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')
    expect(detect(webp)?.mime).toBe('image/webp')
    expect(detect(new TextEncoder().encode('%PDF-1.7\n'))).toEqual({
      mime: 'application/pdf',
      ext: 'pdf'
    })
  })

  it('ไม่รับไฟล์อื่น แม้ตั้งชื่อหรือ Content-Type ว่าเป็นรูป', () => {
    expect(detect(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull()
    expect(detect(new TextEncoder().encode('<html><script>'))).toBeNull()
    expect(detect(bytes(0x50, 0x4b, 0x03, 0x04))).toBeNull() // zip/docx
    expect(detect(new TextEncoder().encode('RIFF\0\0\0\0WAVE'))).toBeNull()
    expect(detect(new Uint8Array([0x89, 0x50]))).toBeNull()
  })

  it('ชนิดที่ซูเปอร์แอดมินปิดไว้ (attachmentTypes) ไม่รับ แม้ magic bytes ถูก (SYS-2)', () => {
    expect(detectFileType(pdf, ['image/png'])).toBeNull()
    expect(detectFileType(png, ['image/png'])?.mime).toBe('image/png')
    expect(detectFileType(png, [])).toBeNull()
    // เปิดชนิดไว้ก็ยังต้องผ่าน magic bytes
    expect(detectFileType(new TextEncoder().encode('<svg>'), ['image/png'])).toBeNull()
  })
})
