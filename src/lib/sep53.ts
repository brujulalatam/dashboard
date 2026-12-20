/** Only present a challenge matching the exact sign-in text issued by the marketplace. */
export function signInMessage(
  challenge: Record<string, unknown>,
  address: string,
  origin: string,
  expectedNetwork: "testnet" | "public",
  now = Math.floor(Date.now() / 1000),
): string {
  const { message, audience, network, nonce, issued_at: issued, expires_at: expires } = challenge
  if (
    audience !== origin ||
    network !== expectedNetwork ||
    typeof nonce !== "string" ||
    !/^[0-9a-f]{64}$/.test(nonce) ||
    typeof issued !== "number" ||
    !Number.isSafeInteger(issued) ||
    typeof expires !== "number" ||
    !Number.isSafeInteger(expires) ||
    issued > now + 30 ||
    expires <= now ||
    expires - issued !== 300
  )
    throw new Error("Invalid or expired Stellar sign-in challenge")

  const iso = (time: number) => new Date(time * 1000).toISOString().replace(".000Z", "Z")
  const expected = [
    new URL(origin).host + " wants you to sign in with your Stellar account:",
    address,
    "",
    "Audience: " + origin,
    "Network: " + expectedNetwork,
    "Nonce: " + nonce,
    "Issued At: " + iso(issued),
    "Expiration Time: " + iso(expires),
  ].join("\n")
  if (message !== expected) throw new Error("Unexpected Stellar sign-in message")
  return message
}
