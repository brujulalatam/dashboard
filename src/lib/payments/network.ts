/** The network and the token payments use, fixed in the build: a browser never takes them from an answer. */

import { IS_MAINNET } from "@/lib/env"

export const PASSPHRASE = IS_MAINNET
  ? "Public Global Stellar Network ; September 2015"
  : "Test SDF Network ; September 2015"

/** Circle, the issuer of USDC on each network. */
export const USDC_ISSUER = IS_MAINNET
  ? "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
  : "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

/** What `config.network` must say for this build. */
export const NETWORK = IS_MAINNET ? "public" : "testnet"
