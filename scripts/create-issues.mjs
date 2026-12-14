// สร้าง label และ Issue ทุกสตอรี่ของ JodJob จาก issues.json
// วิธีใช้: gh auth login (ครั้งแรก) แล้ว node scripts/create-issues.mjs
// รันซ้ำได้: Issue ที่ชื่อซ้ำของเดิมจะถูกข้าม
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'PasitPukang/JodJob'
const here = dirname(fileURLToPath(import.meta.url))
const { labels, issues } = JSON.parse(readFileSync(join(here, 'issues.json'), 'utf8'))
const gh = (args) =>
  execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

try {
  gh(['auth', 'status'])
} catch {
  console.error('ยังไม่ได้ล็อกอิน GitHub CLI: รัน gh auth login ก่อน')
  process.exit(1)
}

console.log(`สร้าง label ${labels.length} อัน`)
for (const l of labels) {
  gh([
    'label',
    'create',
    l.name,
    '--color',
    l.color,
    '--description',
    l.description,
    '--force',
    '-R',
    REPO
  ])
  console.log('  ✓', l.name)
}

const existing = new Set(
  JSON.parse(
    gh(['issue', 'list', '-R', REPO, '--state', 'all', '--limit', '500', '--json', 'title'])
  ).map((i) => i.title)
)

const dir = mkdtempSync(join(tmpdir(), 'jodjob-'))
let made = 0
try {
  for (const it of issues) {
    if (existing.has(it.title)) {
      console.log('  ข้าม (มีแล้ว)', it.title)
      continue
    }
    const file = join(dir, `${it.id}.md`)
    writeFileSync(file, it.body, 'utf8')
    const url = gh([
      'issue',
      'create',
      '-R',
      REPO,
      '--title',
      it.title,
      '--body-file',
      file,
      ...it.labels.flatMap((l) => ['--label', l])
    ]).trim()
    console.log('  ✓', it.title, url)
    made++
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(`เสร็จ: สร้าง Issue ใหม่ ${made} รายการ`)
