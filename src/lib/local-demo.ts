/** Opt in only via the loopback development runner. No production bypass. */
export const localDemo = import.meta.env.DEV && import.meta.env.PUBLIC_LOCAL_IDENTITY === "1"

export async function connectDemoWallet() {
  if (!localDemo || location.origin !== "http://127.0.0.1:3010") throw new Error("Local testing only")
  const { findLocalWallet, createLocalWallet, activateLocalWallet } = await import("@/lib/local-wallet")
  const id = "demo@localhost.invalid"
  const { address } = findLocalWallet(id) ?? (await createLocalWallet(id))
  activateLocalWallet(address)
  return { publicKey: address }
}

export const testnetPreview = import.meta.env.DEV && import.meta.env.PUBLIC_TESTNET_PREVIEW === "1"

export const realAgents = testnetPreview && import.meta.env.PUBLIC_REAL_AGENTS === "1"
