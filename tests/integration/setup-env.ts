import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const path = resolve(process.cwd(), '.env.local')

try {
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    const key = match[1]
    const value = match[2].trim().replace(/^['"]|['"]$/g, '')
    if (process.env[key] === undefined) process.env[key] = value
  }
} catch {
  // CI must provide environment variables directly.
}

process.env.PAYFAST_ALLOW_LIVE = 'false'
process.env.MERCHANT_CREDENTIALS_ENCRYPTION_KEY ??=
  'v1:' + '11'.repeat(32)
process.env.MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS ??= ''
