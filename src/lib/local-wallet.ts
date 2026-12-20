/**
 * A Stellar wallet that lives in this browser.
 *
 * Someone who signs in with Google, GitHub or an emailed code has no
 * Freighter. CosmosPay's sign-in gives them a wallet instead, and the key of
 * that wallet is generated *here*, on their device: CosmosPay never sees it
 * (see lib/cosmos-auth.ts). This module keeps that key and signs with it, so
 * the rest of the app — the session challenge, the hire flow — signs exactly
 * as it does with Freighter, through lib/wallet.ts, without knowing which
 * kind of wallet is behind it.
 *
 * Where the key is kept, and why that is acceptable today:
 *
 *   - In localStorage, keyed by the account's e-mail, so the same person on
 *     the same browser gets the same wallet back next time.
 *   - The app runs on Stellar testnet, with test money only. A key in
 *     localStorage is readable by any script on this origin; that is the
 *     trade-off of an in-browser wallet without a backup, and it is why this
 *     is not the design for mainnet. Before real money, the key moves into a
 *     sealed backup (CosmosPay's password or passkey boxes) and out of plain
 *     storage.
 *
 * Signing a message follows SEP-53 exactly as the wallets do — SHA-256 of
 * "Stellar Signed Message:\n" + message, then ed25519 — because that is what
 * the marketplace verifies (agent/src/research_agent/wallet_auth.py).
 */

import { localDemo } from "@/lib/local-demo"
import { Buffer } from "buffer"

const WALLETS_KEY = localDemo ? "demo_wallets" : "brujula_local_wallets_v1"
const ACTIVE_KEY = localDemo ? "demo_active" : "brujula_local_wallet_active_v1"
const storage = () => localDemo ? sessionStorage : localStorage

type Stored = { address: string; secret: string; createdAt: number }
type Book = Record<string, Stored>

function read(): Book {
  if (typeof window === "undefined") return {}
  try {
    const raw = storage().getItem(WALLETS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : {}
    return parsed && typeof parsed === "object" ? (parsed as Book) : {}
  } catch {
    return {}
  }
}

function write(book: Book): void {
  storage().setItem(WALLETS_KEY, JSON.stringify(book))
}

function normalise(email: string): string {
  return email.trim().toLowerCase()
}

/** The wallet kept for this e-mail on this browser, if there is one. */
export function findLocalWallet(email: string): { address: string } | null {
  const entry = read()[normalise(email)]
  return entry ? { address: entry.address } : null
}

/** A new keypair for this e-mail, stored and returned. */
export async function createLocalWallet(email: string): Promise<{ address: string }> {
  const { Keypair } = await import("@stellar/stellar-sdk")
  const kp = Keypair.random()
  const book = read()
  book[normalise(email)] = { address: kp.publicKey(), secret: kp.secret(), createdAt: Date.now() }
  write(book)
  return { address: kp.publicKey() }
}

function secretFor(address: string): string | null {
  for (const entry of Object.values(read())) {
    if (entry.address === address) return entry.secret
  }
  return null
}

/** Make this wallet the one the app signs with. */
export function activateLocalWallet(address: string): void {
  if (!secretFor(address)) throw new Error("No hay una billetera guardada para esa dirección.")
  storage().setItem(ACTIVE_KEY, address)
}

/** Stop signing with the in-browser wallet. The key itself is kept. */
export function deactivateLocalWallet(): void {
  if (typeof window === "undefined") return
  storage().removeItem(ACTIVE_KEY)
}

/** The address of the active in-browser wallet, or null. */
export function getActiveLocalAddress(): string | null {
  if (typeof window === "undefined") return null
  const address = storage().getItem(ACTIVE_KEY)
  return address && secretFor(address) ? address : null
}

async function activeKeypair() {
  const address = getActiveLocalAddress()
  const secret = address ? secretFor(address) : null
  if (!secret) throw new Error("No hay una billetera activa en este navegador.")
  const { Keypair } = await import("@stellar/stellar-sdk")
  return Keypair.fromSecret(secret)
}

/** Sign a transaction envelope with the in-browser wallet. */
export async function signTransactionLocal(xdr: string, networkPassphrase: string): Promise<string> {
  const kp = await activeKeypair()
  const { TransactionBuilder } = await import("@stellar/stellar-sdk")
  const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase)
  tx.sign(kp)
  return tx.toXDR()
}

/** SEP-53 message signature, base64 — what the marketplace's login accepts. */
export async function signMessageLocal(message: string): Promise<string> {
  const kp = await activeKeypair()
  const { hash } = await import("@stellar/stellar-sdk")
  const payload = Buffer.concat([Buffer.from("Stellar Signed Message:\n", "utf8"), Buffer.from(message, "utf8")])
  return Buffer.from(kp.sign(hash(payload))).toString("base64")
}

/**
 * A raw ed25519 signature over the UTF-8 bytes of `message`, base64.
 *
 * CosmosPay's sign-in message is signed this way — no SEP-53 prefix, no
 * hash — so it is a separate function rather than an option on the one above.
 */
export async function signRawWithAddress(address: string, message: string): Promise<string> {
  const secret = secretFor(address)
  if (!secret) throw new Error("No hay una billetera guardada para esa dirección.")
  const { Keypair } = await import("@stellar/stellar-sdk")
  const kp = Keypair.fromSecret(secret)
  return Buffer.from(kp.sign(Buffer.from(message, "utf8"))).toString("base64")
}
