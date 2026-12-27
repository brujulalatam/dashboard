/** Open disputes, for admins. */

import type { APIRoute } from "astro"
import { forwardAdmin } from "@/lib/payments/admin-forward"

export const GET: APIRoute = (context) => forwardAdmin(context, "/disputes?limit=100")
