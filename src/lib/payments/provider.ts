/**
 * Who holds the money of a job: Trustless Work (`/api/v2/payments`).
 *
 * Brújula's own escrow was the provider before. Its screens and clients are
 * still here, and a build with `PUBLIC_PAYMENT_PROVIDER=brujula` goes back to
 * them. The local demo and the testnet lab always use their own flow.
 */

import { localDemo, testnetPreview } from "@/lib/local-demo"

export const trustlessWork =
  !localDemo && !testnetPreview && import.meta.env.PUBLIC_PAYMENT_PROVIDER?.trim().toLowerCase() !== "brujula"
