// Shared by the db:* scripts: reads .env, checks that SUPABASE_DB_URL is the
// same project as VITE_SUPABASE_URL, connects, and backs up portal data.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

export const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n')
    .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]),
)
export const fail = msg => { console.error(`\n✖ ${msg}`); process.exit(1) }

export async function connect() {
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
  return client
}

/** Row count of every portal (ip_*) table. */
export async function countRows(client) {
  const { rows: tables } = await client.query(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' and table_name like 'ip\\_%' order by 1`)
  const counts = {}
  for (const { table_name: t } of tables) {
    counts[t] = (await client.query(`select count(*)::int as n from public.${client.escapeIdentifier(t)}`)).rows[0].n
  }
  return counts
}

/**
 * Copies every portal table to backups/<time>/<table>.json inside a READ ONLY
 * transaction, so the backup itself can never change the database.
 * The files hold student personal data: backups/ is git-ignored; keep it private.
 */
export async function backup(client) {
  const dir = join('backups', new Date().toISOString().replace(/[:.]/g, '-'))
  mkdirSync(dir, { recursive: true })
  await client.query('begin transaction isolation level repeatable read read only')
  try {
    const counts = await countRows(client)
    for (const t of Object.keys(counts)) {
      const { rows } = await client.query(`select * from public.${client.escapeIdentifier(t)}`)
      writeFileSync(join(dir, `${t}.json`), JSON.stringify(rows, null, 1))
    }
    writeFileSync(join(dir, '_counts.json'), JSON.stringify({ at: new Date().toISOString(), counts }, null, 2))
    await client.query('commit')
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    console.log(`Backed up ${Object.keys(counts).length} tables (${total} rows) to ${dir}`)
    return { dir, counts }
  } catch (e) {
    await client.query('rollback').catch(() => {})
    throw e
  }
}
