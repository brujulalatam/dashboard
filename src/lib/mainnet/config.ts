/**
 * Brújula's contracts on Stellar mainnet.
 *
 * The rest of the dashboard follows `PUBLIC_STELLAR_NETWORK`; the mainnet
 * screen (`/mainnet`) always talks to mainnet, whatever that variable says,
 * because these contracts exist only there. They have no admin and no
 * upgrade: the ids below are the whole deployment. The backend repository
 * records how they were deployed (`contracts/deployments/mainnet.json`).
 */

export const MAINNET = {
  network: "public",
  passphrase: "Public Global Stellar Network ; September 2015",
  /** A Soroban RPC that answers browsers (CORS). Override with PUBLIC_MAINNET_RPC_URL. */
  rpcUrl: (import.meta.env.PUBLIC_MAINNET_RPC_URL?.trim() || "https://soroban-rpc.mainnet.stellar.gateway.fm").replace(
    /\/+$/,
    "",
  ),
  /** tool-registry-v2: agents, their terms and their reputation. */
  registry: "CDOULZTUKWDYTY4BMCD5NJQ2HWO6CQ3P7LV4WHF3SM2RUKOEEEMM54SF",
  /**
   * usdc-escrow-v2, Brújula's own escrow. Not deployed on mainnet, where
   * escrows are planned on Trustless Work. The screen hides the hire and
   * payment sections while this is null.
   */
  escrow: null as string | null,
  /** Circle's USDC, as its Stellar Asset Contract (issuer GA5ZSEJY…KZVN). */
  token: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
  explorer: "https://stellar.expert/explorer/public",
} as const

export const txUrl = (hash: string) => `${MAINNET.explorer}/tx/${hash}`
export const contractUrl = (id: string) => `${MAINNET.explorer}/contract/${id}`
export const accountUrl = (id: string) => `${MAINNET.explorer}/account/${id}`
