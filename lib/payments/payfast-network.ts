/**
 * PayFast source ranges as documented at the time of implementation.
 * Override in tests or via the injected range list if PayFast updates them.
 */
export const DEFAULT_PAYFAST_IP_RANGES = [
  '197.97.145.144/28',
  '41.74.179.192/27',
  '102.216.36.0/28',
  '102.216.36.128/28',
  '144.126.193.139/32',
] as const

function parseIpv4(value: string): number | null {
  const trimmed = value.trim().replace(/^::ffff:/, '')
  const parts = trimmed.split('.')
  if (parts.length !== 4) return null

  let result = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const octet = Number(part)
    if (octet < 0 || octet > 255) return null
    result = (result << 8) | octet
  }
  return result >>> 0
}

function isIpv4InRange(ip: number, range: string): boolean {
  const [address, bitsRaw] = range.trim().split('/')
  const base = parseIpv4(address)
  if (base === null) return false

  const bits = bitsRaw === undefined ? 32 : Number(bitsRaw)
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false

  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return (ip & mask) === (base & mask)
}

export function isAllowedPayFastIp(
  sourceIp: string | null | undefined,
  ranges: readonly string[] = DEFAULT_PAYFAST_IP_RANGES,
): boolean {
  if (!sourceIp) return false
  const ip = parseIpv4(sourceIp)
  if (ip === null) return false
  return ranges.some((range) => isIpv4InRange(ip, range))
}

export function firstForwardedIp(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null
  return headerValue.split(',')[0]?.trim() || null
}
