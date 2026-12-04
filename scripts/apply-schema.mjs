// Applies supabase/schema.sql to the Supabase database named in .env.
//
//   npm run db:apply
//
// Data comes first, so it:
//   1. backs up every portal table (read-only) to backups/<time>/ — stops if that fails;
//   2. applies schema.sql in ONE transaction (idempotent: safe to re-run);
//   3. counts the rows of every portal table again inside that transaction and
//      ROLLS BACK if any table would lose a row — the database is then unchanged.
//
// Needs SUPABASE_DB_URL in .env (Supabase dashboard → Connect → Session pooler).
// Refuses to run if that database isn't the project in VITE_SUPABASE_URL.

import { readFileSync } from 'node:fs'
import { backup, connect, countRows, env } from './db.mjs'

const client = await connect()

let before
try {
  ({ counts: before } = await backup(client))
} catch (e) {
  console.error(`\n✖ Backup failed, nothing applied: ${e.message}`)
  await client.end(); process.exit(1)
}

const SCHEMA = 'supabase/schema.sql'
const sql = readFileSync(SCHEMA, 'utf8')
try {
  await client.query('begin')
  // Who can do what before the update (for the access guard below)
  const adminsBefore = (await client.query('select lower(email) as email, role, campus from public.ip_campus_admins')).rows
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

  // Data guard: no portal table may end up with fewer rows than before.
  const after = await countRows(client)
  const lost = Object.entries(before).filter(([t, n]) => (after[t] ?? 0) < n)
  if (lost.length) {
    throw new Error(`would remove rows (${lost.map(([t, n]) => `${t}: ${n} → ${after[t] ?? 'missing'}`).join(', ')})`)
  }

  // Access guard: every admin keeps their role and every college they had.
  const adminsAfter = new Map((await client.query('select lower(email) as email, role, campuses from public.ip_campus_admins')).rows.map(r => [r.email, r]))
  const changed = adminsBefore.filter(o => {
    const n = adminsAfter.get(o.email)
    if (!n) return true
    if (o.email && specials.includes(o.email)) return false     // promoted on purpose via IP_SPECIAL_ADMINS
    return n.role !== o.role || (o.role !== 'special' && !(n.campuses ?? []).includes(o.campus))
  })
  if (changed.length) throw new Error(`would change admin access (${changed.map(o => o.email).join(', ')})`)

  await client.query("notify pgrst, 'reload schema'")
  await client.query('commit')
  console.log(`\nApplied ${SCHEMA} (committed) and asked the API to reload. No rows were removed and every admin kept their access.`)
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
console.log('\nExpected: table 18, function 24, campus column 1, special admin at least 1.')
if (!rows.find(r => r.kind === 'special admin')?.n) console.log('⚠ No special admin yet: set IP_SPECIAL_ADMINS in .env and re-run, or nobody can open the admin pages.')
