// 0-Token Local Inbox Watcher: scans a user's private local inbox directory for drop-in JD / task files.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { homedir } from 'node:os'

const defaultInbox = join(
  process.env.SOUL_FISH_USER_DATA || join(process.env.DSH_SOUL_FISH_HOME || join(homedir(), '.soul-fish'), 'autoloop'),
  'jobs',
  'inbox',
)
const inboxDir = resolve(process.argv[2] || defaultInbox)
if (!existsSync(inboxDir)) mkdirSync(inboxDir, { recursive: true })

const files = readdirSync(inboxDir).filter((f) => /\.(md|txt|json)$/i.test(f))
const events = []

for (const file of files.slice(0, 10)) {
  const full = join(inboxDir, file)
  const raw = readFileSync(full, 'utf8').trim()
  if (!raw) continue
  const slug = basename(file)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .slice(0, 48)
  events.push({
    id: `job-inbox-${slug}`,
    type: 'job.discovered',
    subject: `inbox/${basename(file)}`,
    summary: `本地待评估岗位：${basename(file)}`,
    detail: raw.slice(0, 4000),
  })
}

console.log(`岗位收件箱扫描完成：${events.length} 份待评估文件`)
console.log('')
console.log('```agent-autoloop')
console.log(JSON.stringify({ events }))
console.log('```')
