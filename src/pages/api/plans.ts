/** An idea, turned into a project plan by the PM. */

import type { APIRoute } from "astro"
import { forwardPlan } from "@/lib/plans-forward"

export const POST: APIRoute = (context) => forwardPlan(context, "/plans")
