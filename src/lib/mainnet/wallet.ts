/**
 * The wallet that signs the mainnet screen's calls.
 *
 * Cosmos Pay's web client finds the Stellar wallets installed in this browser
 * (Cosmos Pay Wallet, Freighter, xBull, Albedo, Rabet, Lobstr…) and signs
 * with the one the person picks, always for the mainnet passphrase. The key
 * stays in the wallet; the page only ever sees the address and the signed
 * transaction.
 *
 * This is separate from the dashboard's sign-in wallet (`@/lib/wallet`), which
 * follows `PUBLIC_STELLAR_NETWORK` and does not know Cosmos Pay Wallet.
 */

import { MAINNET } from "@/lib/mainnet/config"
import type { Signer } from "@/lib/mainnet/soroban"

export interface WalletChoice {
  id: string
  name: string
}

export interface ConnectedWallet {
  address: string
  name: string
  sign: Signer
}

type Client = InstanceType<(typeof import("@cosmosapp/pay_sdk/web"))["WebClient"]>
let client: Client | null = null

async function webClient(): Promise<Client> {
  if (!client) {
    const { WebClient } = await import("@cosmosapp/pay_sdk/web")
    client = new WebClient({ network: MAINNET.network })
  }
  return client
}

/** The Stellar wallets this browser has, in Cosmos Pay's priority order. */
export async function availableWallets(): Promise<WalletChoice[]> {
  const wallets = await (await webClient()).wallets.available()
  return wallets.map((w) => ({ id: w.id, name: w.name }))
}

/** Asks `choice` for its account, then signs as that account on mainnet. */
export async function connectWallet(choice: WalletChoice): Promise<ConnectedWallet> {
  const web = await webClient()
  const { address } = await web.connect({
    wallet: choice.id,
    network: MAINNET.network,
  })
  const adapter = web.wallets.get(choice.id)
  if (!adapter) throw new Error(`${choice.name} is not available`)
  return {
    address,
    name: choice.name,
    sign: (unsignedXdr) =>
      adapter.signTransaction(unsignedXdr, {
        networkPassphrase: MAINNET.passphrase,
        network: MAINNET.network,
        address,
      }),
  }
}
