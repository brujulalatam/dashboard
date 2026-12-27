/**
 * The request someone typed on the landing, carried into the app.
 *
 * The landing used to keep it in `sessionStorage` under `brujula:request` and
 * open the catalogue. The landing now lives on another origin, so it sends
 * the same two values in the URL instead:
 * `/agents?prompt=<text>&chip=<label>` (either may be missing). The
 * catalogue moves them into that same `sessionStorage` record, takes them out
 * of the address bar, and the screen the person picks next (the hire form or
 * the PM) starts with the request already written. It is used once.
 */

import type { Key } from "@/lib/i18n/translate"

export const REQUEST_KEY = "brujula:request"

/** Longest request kept; the landing's box is far shorter in practice. */
const MAX_PROMPT = 2000
const MAX_CHIP = 60

export interface PendingRequest {
  prompt: string
  chip?: string
}

function clean(value: string | null | undefined, max: number): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, max)
}

/** The request saved for this tab, if any. */
export function readPendingRequest(): PendingRequest | null {
  try {
    const raw = window.sessionStorage.getItem(REQUEST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingRequest> | null
    const prompt = typeof parsed?.prompt === "string" ? clean(parsed.prompt, MAX_PROMPT) : ""
    const chip = typeof parsed?.chip === "string" ? clean(parsed.chip, MAX_CHIP) : ""
    if (!prompt && !chip) return null
    return chip ? { prompt, chip } : { prompt }
  } catch {
    return null
  }
}

/** Forget the tab's request. */
export function clearPendingRequest(): void {
  try {
    window.sessionStorage.removeItem(REQUEST_KEY)
  } catch {
    // Private mode: nothing was kept, so there is nothing to clear.
  }
}

/** The request's text, consumed: a screen that writes it into its box calls this once. */
export function takePendingPrompt(): string {
  const pending = readPendingRequest()
  if (!pending?.prompt) return ""
  clearPendingRequest()
  return pending.prompt
}

/**
 * Move `prompt` and `chip` from the address bar into the tab's record and
 * take them out of the URL (so a reload or a shared link does not carry
 * them). Returns the request, or null when the URL had neither.
 */
export function takeRequestFromUrl(): PendingRequest | null {
  const url = new URL(window.location.href)
  const params = url.searchParams
  if (!params.has("prompt") && !params.has("chip")) return null

  const prompt = clean(params.get("prompt"), MAX_PROMPT)
  const chip = clean(params.get("chip"), MAX_CHIP)
  const rest = new URLSearchParams([...params].filter(([name]) => name !== "prompt" && name !== "chip"))
  const query = rest.toString()
  window.history.replaceState(window.history.state, "", `${url.pathname}${query ? `?${query}` : ""}${url.hash}`)

  if (!prompt && !chip) return null
  const request: PendingRequest = chip ? { prompt, chip } : { prompt }
  try {
    window.sessionStorage.setItem(REQUEST_KEY, JSON.stringify(request))
  } catch {
    // Private mode: the request is simply not kept, as on the landing.
  }
  return request
}

/** The landing's task chips (in either language) and the catalogue group each one means. */
const CHIP_GROUPS: Record<string, Key> = {
  investigar: "home.group.research",
  research: "home.group.research",
  competencia: "home.group.research",
  competitors: "home.group.research",
  escribir: "home.group.writing",
  write: "home.group.writing",
  decidir: "home.group.technical",
  decide: "home.group.technical",
}

function normalise(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
}

/** The catalogue group for a landing chip, or null for a label it does not know. */
export function groupForChip(chip: string | undefined): Key | null {
  return chip ? (CHIP_GROUPS[normalise(chip)] ?? null) : null
}
