import { signInMessage } from "@/lib/sep53"

const origin = "http://127.0.0.1:3010"
const address = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"
const nonce = "ab".repeat(32)
const message = [
  "127.0.0.1:3010 wants you to sign in with your Stellar account:",
  address,
  "",
  "Audience: " + origin,
  "Network: testnet",
  "Nonce: " + nonce,
  "Issued At: 2026-01-01T00:00:00Z",
  "Expiration Time: 2026-01-01T00:05:00Z",
].join("\n")
const now = Date.UTC(2026, 0, 1) / 1000
const challenge = {
  message,
  network: "testnet",
  audience: origin,
  nonce,
  issued_at: now,
  expires_at: now + 300,
}
test("passes the exact backend message to the signer", () => {
  expect(signInMessage(challenge, address, origin, "testnet", now)).toBe(message)
})
test("rejects mismatched wallet, origin, network, nonce, content or lifetime", () => {
  for (const patch of [
    { message: message + " " },
    { network: "public" },
    { audience: "http://localhost:3002" },
    { nonce: "ab" },
    { expires_at: now + 301 },
  ])
    expect(() => signInMessage({ ...challenge, ...patch }, address, origin, "testnet", now)).toThrow()
  expect(() => signInMessage(challenge, address + "X", origin, "testnet", now)).toThrow()
  expect(() => signInMessage(challenge, address, origin, "testnet", now + 300)).toThrow()
  expect(() => signInMessage(challenge, address, origin, "testnet", now - 31)).toThrow()
})
