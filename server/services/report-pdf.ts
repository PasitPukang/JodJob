// แปลง .docx → PDF ด้วย LibreOffice (RPT-2)
// ความปลอดภัย: spawn แบบ execFile (ไม่ผ่าน shell) args คงที่ ไฟล์เข้าเป็น .docx ที่ระบบสร้างเอง
// ทุกคำขอใช้โฟลเดอร์ชั่วคราวใหม่ (mkdtemp) รวม profile ของ LibreOffice (-env:UserInstallation) และ HOME
// จึงรันพร้อมกันได้และใช้ได้ใน container ที่รันเป็น user node, มี timeout ที่ kill จริง, ลบทิ้งใน finally, จำกัดขนาดไฟล์ออก
import { spawn, type SpawnOptions } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export type DocxToPdf = (docx: Buffer) => Promise<Buffer>

export const PDF_TIMEOUT_MS = 60_000
export const PDF_MAX_BYTES = 50 * 1024 * 1024
export const PDF_MAX_CONCURRENT = 2

// ไม่มี LibreOffice ในเครื่อง (เช่นเครื่อง dev) → 503
export class PdfUnavailableError extends Error {}
export class PdfTimeoutError extends Error {}
export class PdfConvertError extends Error {}
// student = คนนี้กำลังแปลงอยู่แล้ว (429), global = เต็มคิวทั้งระบบ (503)
export class PdfBusyError extends Error {
  constructor(readonly scope: 'student' | 'global') {
    super(`pdf busy (${scope})`)
  }
}

interface ChildLike {
  pid?: number
  kill(signal?: NodeJS.Signals): boolean
}
export type ExecFileLike = (
  file: string,
  args: string[],
  options: SpawnOptions,
  callback: (error: (Error & { code?: unknown }) | null) => void
) => ChildLike

// ใช้ spawn แทน execFile เพราะ execFile ไม่ส่ง detached ต่อ (ต้องใช้ kill ทั้ง process group)
// ไม่เก็บ stdout/stderr (stdio ignore) จึงไม่มี buffer โตไม่จำกัด
const spawnRun: ExecFileLike = (file, args, options, callback) => {
  const child = spawn(file, args, { ...options, shell: false, stdio: 'ignore' })
  child.once('error', (e) => callback(e))
  child.once('exit', (code, signal) =>
    callback(code === 0 ? null : new Error(`soffice exited with ${code ?? signal}`))
  )
  return child
}

// soffice เป็น script ที่แตก process ลูก (soffice.bin) จึง kill ทั้ง process group บน POSIX
function killTree(child: ChildLike) {
  try {
    if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL')
    else child.kill('SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

export function createSofficeConverter(
  opts: { binary?: string; timeoutMs?: number; maxBytes?: number; run?: ExecFileLike } = {}
): DocxToPdf {
  const binary = opts.binary || 'soffice'
  const timeoutMs = opts.timeoutMs ?? PDF_TIMEOUT_MS
  const maxBytes = opts.maxBytes ?? PDF_MAX_BYTES
  const run = opts.run ?? spawnRun

  return async (docx) => {
    const dir = await mkdtemp(join(tmpdir(), 'jodjob-pdf-'))
    try {
      const input = join(dir, 'report.docx')
      await writeFile(input, docx)
      await new Promise<void>((resolve, reject) => {
        let settled = false
        const done = (err?: Error) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          if (err) reject(err)
          else resolve()
        }
        const child = run(
          binary,
          [
            '--headless',
            '--norestore',
            '--nolockcheck',
            '--nodefault',
            `-env:UserInstallation=${pathToFileURL(join(dir, 'profile')).href}`,
            '--convert-to',
            'pdf',
            '--outdir',
            dir,
            input
          ],
          {
            env: { ...process.env, HOME: dir, TMPDIR: dir },
            detached: process.platform !== 'win32',
            windowsHide: true
          },
          (err) => {
            if (!err) return done()
            if (err.code === 'ENOENT') return done(new PdfUnavailableError(`${binary} not found`))
            done(new PdfConvertError(err.message))
          }
        )
        // ไม่รอ callback หลัง kill: คำขอต้องจบภายใน timeout แน่นอน (callback ของ spawn เป็น async เสมอ)
        const timer = setTimeout(() => {
          killTree(child)
          done(new PdfTimeoutError(`soffice timed out after ${timeoutMs}ms`))
        }, timeoutMs)
      })
      const out = join(dir, 'report.pdf')
      const info = await stat(out).catch(() => null)
      if (!info?.isFile()) throw new PdfConvertError('soffice produced no pdf')
      if (info.size > maxBytes) throw new PdfConvertError(`pdf too large (${info.size} bytes)`)
      return await readFile(out)
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }
}

// shortcut: นับในหน่วยความจำของ process เดียว ถ้ารันหลาย instance ต้องย้ายไป Redis/DB lock
export function createPdfLimiter(maxConcurrent = PDF_MAX_CONCURRENT) {
  const active = new Set<string>()
  return async function limit<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (active.has(key)) throw new PdfBusyError('student')
    if (active.size >= maxConcurrent) throw new PdfBusyError('global')
    active.add(key)
    try {
      return await fn()
    } finally {
      active.delete(key)
    }
  }
}

export const pdfLimiter = createPdfLimiter()
