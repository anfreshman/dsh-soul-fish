// 0-Token GitHub AI/OSS Watcher (stateless & idempotent via agent-autoloop event ID deduplication)
const DEFAULT_QUERIES = [
  { tag: 'formal-spec', q: '"formal verification" LLM stars:>=10' },
  { tag: 'tlaplus', q: 'tlaplus OR "TLA+" stars:>=15' },
  { tag: 'auto-repair', q: '"program repair" LLM OR "auto-fix" agent stars:>=20' },
  { tag: 'ai-qa', q: '"test generation" LLM OR "mutation testing" AI stars:>=20' },
  { tag: 'rule-guardrails', q: 'guardrails agent OR "policy" agent stars:>=30' },
]

const queries = process.env.SOUL_FISH_OSS_QUERIES
  ? JSON.parse(process.env.SOUL_FISH_OSS_QUERIES)
  : DEFAULT_QUERIES

const slot = Math.floor(Date.now() / (4 * 3600_000)) % queries.length
const chosen = queries[slot]
const sinceDate = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10)
const query = `${chosen.q} pushed:>=${sinceDate}`
const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=5`

const headers = {
  'User-Agent': 'dsh-soul-fish-autoloop-watcher',
  Accept: 'application/vnd.github+json',
}
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`

const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) })
if (!res.ok) {
  console.error(`GitHub API ${res.status}: ${await res.text()}`)
  process.exit(1)
}
const data = await res.json()
const items = (data.items ?? []).slice(0, 5)

const events = items.map((repo) => {
  const slug = String(repo.full_name).toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    id: `oss-${slug}`,
    type: 'oss.discovered',
    subject: String(repo.full_name),
    summary: `[${chosen.tag}] ${repo.full_name} (★${repo.stargazers_count}) - ${(repo.description ?? '').slice(0, 140)}`,
    detail: JSON.stringify(
      {
        direction: chosen.tag,
        full_name: repo.full_name,
        stars: repo.stargazers_count,
        language: repo.language,
        topics: repo.topics ?? [],
        pushed_at: repo.pushed_at,
        description: repo.description ?? '',
        url: repo.html_url,
      },
      null,
      2,
    ),
    link: String(repo.html_url),
  }
})

console.log(`AI 开源探针（方向：${chosen.tag}）扫描到 ${events.length} 个候选仓库`)
console.log('')
console.log('```agent-autoloop')
console.log(JSON.stringify({ events }))
console.log('```')
