// Read-only copy of every portal table to backups/<time>/ as JSON.
//
//   npm run db:backup
//
// Never writes to the database (READ ONLY transaction). db:apply also runs it first.
import { backup, connect } from './db.mjs'

const client = await connect()
try { await backup(client) } finally { await client.end() }
