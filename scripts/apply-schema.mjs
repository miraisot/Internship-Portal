// Applies supabase/schema.sql to the Supabase database named in .env, in ONE
// transaction, then reloads the API cache and checks the result through the
// same connection. Safe to re-run (schema.sql is idempotent). If anything
// fails, it rolls back and nothing changes.
//
//   npm run db:apply
//
// Needs SUPABASE_DB_URL in .env (Supabase dashboard → Connect → Session pooler).
// Refuses to run if that database isn't the project in VITE_SUPABASE_URL.

import { readFileSync } from 'node:fs'
import pg from 'pg'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n')
    .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]),
)
const fail = msg => { console.error(`\n✖ ${msg}`); process.exit(1) }

const url = env.SUPABASE_DB_URL || process.env.SUPABASE_DB_URL
if (!url) fail('Add SUPABASE_DB_URL to .env (Supabase → Connect → Session pooler).')

// Parse by hand so a password containing "@" or ":" still works.
const m = url.match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/:]+):(\d+)\/([^?]+)/)
if (!m) fail('SUPABASE_DB_URL is not a postgresql://user:password@host:port/db URL.')
const [, user, password, host, port, database] = m

const apiRef = (env.VITE_SUPABASE_URL || '').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
const dbRef = user.split('.')[1] || host.split('.')[1]
console.log(`Portal API project: ${apiRef ?? '(none)'}`)
console.log(`Database project:   ${dbRef ?? '(unknown)'}  (${host})`)
if (!apiRef || apiRef !== dbRef) fail('These are different projects. Fix .env so both point at the same Supabase project.')

const client = new pg.Client({ user, password: decodeURIComponent(password), host, port: Number(port), database, ssl: { rejectUnauthorized: false } })
await client.connect()

const SCHEMA = 'supabase/schema.sql'
const sql = readFileSync(SCHEMA, 'utf8')
try {
  await client.query('begin')
  await client.query(sql)
  // Optional: IP_SPECIAL_ADMINS=a@x.edu,b@x.edu in .env adds them as special admins
  // (Web-Evaluator admins are NOT portal admins; someone has to be the first one).
  const specials = (env.IP_SPECIAL_ADMINS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  for (const e of specials) {
    await client.query(
      `insert into public.ip_campus_admins (email, role, campus) values ($1, 'special', null)
       on conflict (email) do update set role = 'special', campus = null`, [e])
  }
  if (specials.length) console.log(`Special admins: ${specials.join(', ')}`)
  await client.query("notify pgrst, 'reload schema'")
  await client.query('commit')
  console.log(`\nApplied ${SCHEMA} (committed) and asked the API to reload.`)
} catch (e) {
  await client.query('rollback').catch(() => {})
  const line = e.position ? sql.slice(0, Number(e.position)).split('\n').length : null
  console.error(`\n✖ ${SCHEMA}${line ? `:${line}` : ''}: ${e.message}`)
  if (line) console.error(`  > ${sql.split('\n')[line - 1].trim()}`)
  console.error('Rolled back; the database is unchanged.')
  await client.end(); process.exit(1)
}

const { rows } = await client.query(`
  select 'table' as kind, count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name like 'ip\\_%'
  union all select 'function', count(*)::int from information_schema.routines where routine_schema = 'public' and routine_name like 'ip\\_%'
  union all select 'campus column', count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'ip_cycles' and column_name = 'campus'
  union all select 'special admin', count(*)::int from public.ip_campus_admins where role = 'special'`)
await client.end()
for (const r of rows) console.log(`  ${r.kind}: ${r.n}`)
console.log('\nExpected: table 16, function 21, campus column 1, special admin at least 1.')
if (!rows.find(r => r.kind === 'special admin')?.n) console.log('⚠ No special admin yet: set IP_SPECIAL_ADMINS in .env and re-run, or nobody can open the admin pages.')
