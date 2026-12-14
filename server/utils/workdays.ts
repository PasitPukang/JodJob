/**
 * นับจำนวนวันทำงาน (จันทร์–ศุกร์) ระหว่าง start ถึง end รวมทั้งสองวัน
 * เทียบตามวันที่ในเวลาท้องถิ่น ไม่สนใจเวลา ถ้า start อยู่หลัง end ได้ 0
 * ใช้เวลาเที่ยงวันเป็นจุดอ้างอิง เพราะบาง timezone เปลี่ยน DST ตอนเที่ยงคืน
 * (เช่น America/Santiago) ทำให้ 00:00 ไม่มีอยู่จริงและวันสุดท้ายหลุดจากการนับ
 */
export function countWorkdays(start: Date, end: Date): number {
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12)
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 12)
  let count = 0
  while (day <= last) {
    const weekday = day.getDay()
    if (weekday !== 0 && weekday !== 6) count++
    day.setDate(day.getDate() + 1)
  }
  return count
}
