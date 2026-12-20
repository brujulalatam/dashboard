import { MARKETPLACE_URL } from "@/lib/env"

// The selection and its access token have the same lifetime: a single Testnet tab.
// Never cache a signature, a challenge or a signed transaction.
const key = "brujula:sep53:testnet:v1:" + MARKETPLACE_URL
type Access = { address: string; token: string; expires: number }
type Exchange = () => Promise<{ token: string; expires_in: number }>
let pending: { address: string; promise: Promise<string> } | undefined
let generation = 0

export function forgetRemote() {
  generation++
  pending = undefined
  sessionStorage.removeItem(key)
}

function cached(address: string) {
  const raw = sessionStorage.getItem(key)
  if (!raw) return
  try {
    const data: Access = JSON.parse(raw)
    if (
      data.address === address &&
      typeof data.token === "string" &&
      data.token &&
      Number.isSafeInteger(data.expires) &&
      data.expires > Date.now()
    )
      return data.token
  } catch {
    // A broken or obsolete record must not prevent a fresh login.
  }
  sessionStorage.removeItem(key)
}

export function invalidateAccess(token: string) {
  const raw = sessionStorage.getItem(key)
  if (!raw) return
  try {
    if (JSON.parse(raw).token !== token) return
  } catch {
    // Discard invalid storage too.
  }
  forgetRemote()
}

export async function agentAccess(address: string, current: () => Promise<string>, exchange: Exchange) {
  const initial = generation
  const active = await current()
  if (initial !== generation) throw Error("account")
  if (active !== address) {
    forgetRemote()
    throw Error("account")
  }
  if (pending?.address === address) return pending.promise
  if (pending) forgetRemote()
  const existing = cached(address)
  if (existing) return existing

  const version = generation
  const promise = (async () => {
    const { token, expires_in } = await exchange()
    if (typeof token !== "string" || !token || !Number.isSafeInteger(expires_in) || expires_in <= 30)
      throw Error("auth")
    if ((await current()) !== address || version !== generation) throw Error("account")
    const expires = Date.now() + (expires_in - 30) * 1000
    sessionStorage.setItem(key, JSON.stringify({ address, token, expires }))
    return token
  })()
  pending = { address, promise }
  try {
    return await promise
  } finally {
    if (pending?.promise === promise) pending = undefined
  }
}
