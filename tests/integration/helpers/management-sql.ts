import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type ManagementQueryResponse<T> = T[] | {
  value?: T[]
  message?: string
}

function loadLocalEnv(): Record<string, string> {
  const values: Record<string, string> = {}
  const path = resolve(process.cwd(), '.env.local')

  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
      if (!match) continue
      values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '')
    }
  } catch {
    // Process environment remains available as a fallback.
  }

  return { ...values, ...process.env } as Record<string, string>
}

function requiredEnv(name: string): string {
  const value = loadLocalEnv()[name]
  if (!value) throw new Error(`Integration test requires ${name}`)
  return value
}

function projectRef(): string {
  const url = new URL(requiredEnv('NEXT_PUBLIC_SUPABASE_URL'))
  const ref = url.hostname.split('.')[0]
  if (!ref) throw new Error('Could not determine Supabase project ref')
  return ref
}

export async function databaseQuery<T = Record<string, unknown>>(
  query: string,
): Promise<T[]> {
  const token = requiredEnv('SUPABASE_ACCESS_TOKEN')
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef()}/database/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
    },
  )

  const body = (await response.json().catch(() => [])) as ManagementQueryResponse<T>

  if (!response.ok) {
    const message = Array.isArray(body)
      ? JSON.stringify(body)
      : body.message ?? 'unknown error'
    throw new Error(`Database query failed (${response.status}): ${message}`)
  }

  return Array.isArray(body) ? body : body.value ?? []
}

export function quoteLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

export function makeTestSchemaName(): string {
  return `m1_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}
