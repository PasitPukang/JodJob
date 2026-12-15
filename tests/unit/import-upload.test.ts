import { createEvent } from 'h3'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_BYTES } from '../../shared/schemas/import'
import { readCsvUpload } from '../../server/services/import'

function eventWith(headers: Record<string, string>) {
  const req = new IncomingMessage(new Socket())
  Object.assign(req.headers, headers)
  return createEvent(req, new ServerResponse(req))
}

describe('readCsvUpload: จำกัดขนาดก่อนอ่าน body', () => {
  it('ไม่มี Content-Length หรือใหญ่เกินกำหนด = 413', async () => {
    for (const headers of [{}, { 'content-length': String(IMPORT_MAX_BYTES + 64 * 1024 + 1) }]) {
      await expect(readCsvUpload(eventWith(headers))).rejects.toMatchObject({ statusCode: 413 })
    }
  })
})
