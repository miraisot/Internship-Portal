// Loads (or removes) the dummy test data in the Supabase database named in .env.
//
//   npm run db:test-data                 add dummy data (skips if it's already there)
//   npm run db:test-data -- --cleanup    remove exactly the dummy rows
//
// Both run in ONE transaction and only touch portal ip_* tables. Every dummy row is
// tagged (see scripts/test-data.sql) so the cleanup can't hit real data.

import { readFileSync } from 'node:fs'
import pg from 'pg'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n')
    .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]),
)
const fail = msg => { console.error(`\n✖ ${msg}`); process.exit(1) }
const m = (env.SUPABASE_DB_URL || '').match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/:]+):(\d+)\/([^?]+)/)
if (!m) fail('Add SUPABASE_DB_URL to .env (Supabase → Connect → Session pooler).')
const [, user, password, host, port, database] = m
const apiRef = (env.VITE_SUPABASE_URL || '').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
if (!apiRef || apiRef !== (user.split('.')[1] || host.split('.')[1])) fail('SUPABASE_DB_URL and VITE_SUPABASE_URL are different projects.')

const cleanup = process.argv.includes('--cleanup')
const client = new pg.Client({ user, password: decodeURIComponent(password), host, port: Number(port), database, ssl: { rejectUnauthorized: false } })
await client.connect()

const TABLES = ['ip_student_records', 'ip_student_profiles', 'ip_marks', 'ip_documents', 'ip_exceptions', 'ip_cycles', 'ip_applications',
  'ip_positions', 'ip_rounds', 'ip_round_results', 'ip_position_applications', 'ip_readiness_posts', 'ip_assessments',
  'ip_assessment_scores', 'ip_audit_log']
const OTHER = ['profiles', 'projects', 'assignments', 'submissions', 'evaluations', 'student_roster', 'ip_campus_admins']
const count = async list => {
  const out = {}
  for (const t of list) out[t] = Number((await client.query(`select count(*) n from public."${t}"`)).rows[0].n)
  return out
}

const otherBefore = await count(OTHER)
const before = await count(TABLES)
const seeded = Number((await client.query(`select count(*) n from public.ip_positions where company like '[TEST]%'`)).rows[0].n) > 0

if (!cleanup && seeded) { console.log('Dummy data is already loaded. Run with --cleanup first to reload it.'); await client.end(); process.exit(0) }

try {
  await client.query(readFileSync(cleanup ? 'scripts/test-data-cleanup.sql' : 'scripts/test-data.sql', 'utf8'))
} catch (e) {
  await client.query('rollback').catch(() => {})
  await client.end()
  fail(`${e.message}\nRolled back — nothing changed.`)
}

const after = await count(TABLES)
const otherAfter = await count(OTHER)
await client.end()

console.log(`\n${cleanup ? 'Removed' : 'Added'} dummy data:`)
for (const t of TABLES) console.log(`  ${t.padEnd(26)} ${String(before[t]).padStart(4)} → ${after[t]}`)
const changed = OTHER.filter(t => otherBefore[t] !== otherAfter[t])
console.log(changed.length ? `\n⚠ Other tables changed: ${changed.join(', ')}` : `\n✓ Web-Evaluator tables and admins unchanged (${OTHER.join(', ')}).`)
