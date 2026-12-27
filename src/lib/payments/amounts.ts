/** USDC as its smallest units: seven decimals, never a float. */

/** "0.1" → 1000000n. Throws when it is not an amount. */
export function toUnits(usdc: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(usdc.trim())
  if (!match) throw new Error(`"${usdc}" is not an amount of USDC`)
  return BigInt(match[1]) * 10_000_000n + BigInt((match[2] ?? "").padEnd(7, "0"))
}
