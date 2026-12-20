/**
 * Central Stellar network configuration for the frontend.
 *
 * Controlled by environment variables:
 *   PUBLIC_STELLAR_NETWORK  — "TESTNET" (default) or "PUBLIC"
 *   PUBLIC_HORIZON_URL      — overrides the network default
 */

export const STELLAR_NETWORK = import.meta.env.PUBLIC_STELLAR_NETWORK?.trim().toUpperCase() || "TESTNET";

export function marketplaceNetwork() {
  if (STELLAR_NETWORK === "PUBLIC") return "public";
  if (STELLAR_NETWORK === "TESTNET") return "testnet";
  throw new Error("Unsupported Stellar network");
}

export const HORIZON_URL =
  import.meta.env.PUBLIC_HORIZON_URL ||
  (STELLAR_NETWORK === "PUBLIC"
    ? "https://horizon.stellar.org"
    : "https://horizon-testnet.stellar.org");
