import { z } from 'zod'
import { useDb } from '../db'
import { searchTags } from '../services/logs'

// GET /api/tags?q= (LOG-2) แนะนำแท็กที่มีอยู่ ให้ช่องติดแท็กในหน้าบันทึก
export default defineEventHandler(async (event): Promise<{ tags: string[] }> => {
  await requireRole(event)
  const q = z.string().trim().max(50).catch('').parse(getQuery(event).q)
  return { tags: await searchTags(useDb(), q) }
})
