/** A plan and what to change about it, turned into its next version. */

import type { APIRoute } from "astro"
import { forwardPlan } from "@/lib/plans-forward"

export const POST: APIRoute = (context) => forwardPlan(context, "/plans/revisions")
