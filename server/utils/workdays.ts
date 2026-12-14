/**
 * นับจำนวนวันทำงาน (จันทร์–ศุกร์) ระหว่าง start ถึง end รวมทั้งสองวัน
 * เทียบตามวันที่ในเวลาท้องถิ่น ไม่สนใจเวลา ถ้า start อยู่หลัง end ได้ 0
 */
export function countWorkdays(start: Date, end: Date): number {
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  let count = 0
  while (day <= last) {
    const weekday = day.getDay()
    if (weekday !== 0 && weekday !== 6) count++
    day.setDate(day.getDate() + 1)
  }
  return count
}
