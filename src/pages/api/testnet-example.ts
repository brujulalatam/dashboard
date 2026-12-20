import type { APIRoute } from "astro"
import { readFile } from "node:fs/promises"
import { testnetPreview } from "@/lib/local-demo"

export const GET: APIRoute = async ({ url }) => {
  if (!testnetPreview || url.origin !== "http://127.0.0.1:3011") return new Response(null, { status: 404 })
  try {
    const report = JSON.parse(await readFile("testnet-report/report.json", "utf8"))
    const task = url.searchParams.get("task_id") || report.tasks.approval
    const scenario = Object.keys(report.tasks).find((k) => report.tasks[k] === task)
    const agent = url.searchParams.get("handle") || report.agents[0]
    if (!scenario || !["approval", "review", "team", "dispute", "mutual"].includes(scenario)) throw Error()
    if (!/^e2e-[0-9a-f]{10}-[ab]$/.test(agent) || !report.steps[scenario + "-submit-" + agent]) throw Error()
    const path = "testnet-report/" + scenario + "-" + agent
    const json = await readFile(path + ".json", "utf8")
    if (JSON.parse(json).task_id !== task) throw Error()
    const zip = (await readFile(path + ".zip")).toString("base64")
    return Response.json({ json, zip }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return new Response(null, { status: 404 })
  }
}
