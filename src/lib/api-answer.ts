/**
 * The one form of every answer: the API's (`/api/v2`) and the one of this
 * server's own JSON routes.
 *
 *   { "status": 200, "message": "The payment", "code": "ok", "data": { … } }
 *
 * `code` says what happened and never changes: decide and translate by it.
 * `message` is English for whoever develops, never for a screen.
 * No secrets and no Node APIs here: the browser and the server both use it.
 */

export interface Answer<T = unknown> {
  status: number
  message: string
  code: string
  data: T
}

/** A page of a list. */
export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

/** Where the API's resources are. */
export const API_PATH = "/api/v2"

/** A refusal: its HTTP status (0 when nothing answered), its code, and what explains it. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = `${code} (${status})`,
    readonly data: unknown = null,
  ) {
    super(message)
    this.name = "ApiError"
  }

  /** The session is missing, ended or revoked: sign in again. */
  get unauthorized(): boolean {
    return this.status === 401
  }
}

/** Whoever asked stopped waiting (the page changed): not a failure. */
export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError"

function isAnswer(body: unknown): body is Answer {
  return typeof body === "object" && body !== null && "data" in body && typeof (body as Answer).code === "string"
}

/** For what does not come in our form: something in front of the API answered (nginx, Cloudflare), not the API. */
function outsideCode(status: number): string {
  if (status === 429) return "too_many_requests"
  return status >= 502 && status <= 504 ? "unreachable" : "internal_error"
}

/** The refusal in an answer that went wrong. */
export async function refusalOf(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  return isAnswer(body)
    ? new ApiError(response.status, body.code, body.message, body.data)
    : new ApiError(response.status, outsideCode(response.status))
}

/** What an answer carries, or its refusal as an `ApiError`. */
export async function readAnswer<T>(response: Response): Promise<T> {
  if (!response.ok) throw await refusalOf(response)
  const body: unknown = await response.json().catch(() => null)
  if (!isAnswer(body)) throw new ApiError(response.status, "internal_error", "The answer is not in the API's form")
  return body.data as T
}

export interface Call {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  /** Sent as JSON. */
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** The `fetch` arguments of a call: never cached, with its body as JSON. */
export function callInit({ method = "GET", body, headers, signal }: Call = {}): RequestInit {
  return {
    method,
    headers: { Accept: "application/json", ...(body !== undefined && { "Content-Type": "application/json" }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    cache: "no-store",
    signal,
  }
}

/** Call an address that answers in our form. A network that fails is an `ApiError` too: status 0, `unreachable`. */
export async function callApi<T>(url: string, call?: Call, send: typeof fetch = fetch): Promise<T> {
  const response = await send(url, callInit(call)).catch((error: unknown) => {
    if (isAbort(error)) throw error
    throw new ApiError(0, "unreachable", error instanceof Error ? error.message : String(error))
  })
  return readAnswer<T>(response)
}
