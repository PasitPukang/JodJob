import { describe, expect, it } from 'vitest'
import { detectFileType } from '../../server/services/attachments'

const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)])

describe('detectFileType ตรวจชนิดไฟล์จาก magic bytes', () => {
  it('รู้จัก PNG, JPEG, WebP และ PDF', () => {
    expect(detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe(
      'image/png'
    )
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe('image/jpeg')
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')
    expect(detectFileType(webp)?.mime).toBe('image/webp')
    expect(detectFileType(new TextEncoder().encode('%PDF-1.7\n'))).toEqual({
      mime: 'application/pdf',
      ext: 'pdf'
    })
  })

  it('ไม่รับไฟล์อื่น แม้ตั้งชื่อหรือ Content-Type ว่าเป็นรูป', () => {
    expect(
      detectFileType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))
    ).toBeNull()
    expect(detectFileType(new TextEncoder().encode('<html><script>'))).toBeNull()
    expect(detectFileType(bytes(0x50, 0x4b, 0x03, 0x04))).toBeNull() // zip/docx
    expect(detectFileType(new TextEncoder().encode('RIFF\0\0\0\0WAVE'))).toBeNull()
    expect(detectFileType(new Uint8Array([0x89, 0x50]))).toBeNull()
  })
})
