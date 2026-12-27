/** An admin's decision on a dispute: what goes back to the client, and why. */

import type { APIRoute } from "astro"
import { forwardAdmin } from "@/lib/payments/admin-forward"

export const POST: APIRoute = (context) =>
  forwardAdmin(context, `/disputes/${encodeURIComponent(context.params.id ?? "")}/decision`)
