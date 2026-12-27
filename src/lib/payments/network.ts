/** The network and the token payments use, fixed in the build: a browser never takes them from an answer. */

import { IS_MAINNET } from "@/lib/env"
import { MAINNET } from "@/lib/mainnet/config"

export const PASSPHRASE = IS_MAINNET
  ? "Public Global Stellar Network ; September 2015"
  : "Test SDF Network ; September 2015"

/** Circle, the issuer of USDC on each network. */
export const USDC_ISSUER = IS_MAINNET
  ? "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
  : "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

/** tool-registry-v2, where each agent says which account gets paid and which key delivers. */
export const REGISTRY =
  import.meta.env.PUBLIC_REGISTRY_V2_CONTRACT?.trim() ||
  (IS_MAINNET ? MAINNET.registry : "CAKRB3FZ7AAPT6QAAP4SE3NV44YL2DVSD3YZGT4A2VBSXR2WJBTEWBZC")

/**
 * Trustless Work's contract code, as SHA-256 hashes. Pinned in the build: a list from the API would only say what
 * the API wants. Empty accepts any on testnet, and refuses every contract on mainnet.
 */
export const WASM_HASHES: readonly string[] = (import.meta.env.PUBLIC_TRUSTLESS_WORK_WASM_HASHES ?? "")
  .split(",")
  .map((hash) => hash.trim().toLowerCase())
  .filter(Boolean)

/** The contract that holds the money may run this code. */
export function isKnownCode(hash: string, known: readonly string[] = WASM_HASHES, mainnet = IS_MAINNET): boolean {
  return known.length ? known.includes(hash) : !mainnet
}

/** What `config.network` must say for this build. */
export const NETWORK = IS_MAINNET ? "public" : "testnet"
