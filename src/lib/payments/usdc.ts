/**
 * The wallet's own balances, read from Horizon, and test USDC for a wallet
 * that has none. Nothing here goes through Brújula's API.
 */

import { HORIZON_URL } from "@/lib/stellar-env"
import { IS_MAINNET } from "@/lib/env"
import { displayPrice } from "@/lib/registry"
import { PaymentError } from "@/lib/payments/api"
import { PASSPHRASE, USDC_ISSUER } from "@/lib/payments/network"
import { signOwn } from "@/lib/payments/sign"

export type Funds = {
  /** The account exists on Stellar. */
  active: boolean
  trustline: boolean
  /** Units: seven decimals. */
  usdc: bigint
}

type Balance = { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }

/** "12.3400000" → 123400000n. Horizon always sends seven decimals. */
const units = (value: string) => BigInt(value.replace(".", ""))

async function account(address: string, signal?: AbortSignal): Promise<{ sequence: string; balances: Balance[] } | null> {
  const response = await fetch(`${HORIZON_URL}/accounts/${address}`, { cache: "no-store", signal })
  if (response.status === 404) return null
  if (!response.ok) throw new PaymentError("offline", `Horizon HTTP ${response.status}`, response.status)
  return response.json()
}

const usdcLine = (balances: Balance[]) =>
  balances.find((line) => line.asset_code === "USDC" && line.asset_issuer === USDC_ISSUER)

export async function readFunds(address: string, signal?: AbortSignal): Promise<Funds> {
  const found = await account(address, signal)
  const line = usdcLine(found?.balances ?? [])
  return { active: Boolean(found), trustline: Boolean(line), usdc: line ? units(line.balance) : 0n }
}

/** The balance as the sidebar shows it. */
export async function readUsdcBalance(address: string, signal?: AbortSignal): Promise<string> {
  return displayPrice(String((await readFunds(address, signal)).usdc))
}

/** Test XLM is free, and Stellar's own test exchange sells USDC for it. */
export const canGetTestUsdc = !IS_MAINNET

/** Swap test XLM for `amount` USDC, in one transaction the wallet signs. Creates the account and the trustline if needed. */
export async function getTestUsdc(address: string, amount: bigint): Promise<void> {
  if (!canGetTestUsdc) throw new PaymentError("server", "Test USDC only exists on testnet")
  let found = await account(address)
  if (!found) {
    const funded = await fetch(`https://friendbot.stellar.org/?addr=${address}`)
    if (!funded.ok) throw new PaymentError("no_test_usdc", `Friendbot HTTP ${funded.status}`)
    found = await account(address)
    if (!found) throw new PaymentError("no_test_usdc", "The account was not created")
  }

  const wanted = displayPrice(String(amount))
  const query = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: "USDC",
    destination_asset_issuer: USDC_ISSUER,
    destination_amount: wanted,
  })
  const quoted = await fetch(`${HORIZON_URL}/paths/strict-receive?${query}`)
  const offers = quoted.ok
    ? ((await quoted.json())._embedded.records as { source_amount: string; path: Balance[] }[])
    : []
  const best = offers.sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0]
  if (!best) throw new PaymentError("no_test_usdc", "Nobody sells test USDC right now")

  const { Account, Asset, Operation, TransactionBuilder } = await import("stellar-sdk-17")
  const usdc = new Asset("USDC", USDC_ISSUER)
  const builder = new TransactionBuilder(new Account(address, found.sequence), { fee: "10000", networkPassphrase: PASSPHRASE })
  if (!usdcLine(found.balances)) builder.addOperation(Operation.changeTrust({ asset: usdc }))
  builder.addOperation(
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      // Room for the price to move while the wallet is open.
      sendMax: (Number(best.source_amount) * 1.2 + 0.1).toFixed(7),
      destination: address,
      destAsset: usdc,
      destAmount: wanted,
      path: best.path.map((step) =>
        step.asset_type === "native" ? Asset.native() : new Asset(step.asset_code!, step.asset_issuer!),
      ),
    }),
  )
  const signed = await signOwn(builder.setTimeout(180).build(), address)
  const sent = await fetch(`${HORIZON_URL}/transactions`, { method: "POST", body: new URLSearchParams({ tx: signed }) })
  if (!sent.ok) throw new PaymentError("no_test_usdc", `Horizon HTTP ${sent.status}`)
}
