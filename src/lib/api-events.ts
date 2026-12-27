/** The events of a call of the API that tells what happens as it happens (`text/event-stream`). */

export interface ApiEvent<T = unknown> {
  type: "log" | "progress" | "tool_call" | "delivered" | "complete" | "error"
  /** English, for whoever develops. */
  message: string
  /** Only with an `error`: the same codes as any refusal. */
  code?: string
  data: T
  /** ISO 8601. */
  at: string
}

/** One by one, until the stream ends. It fails when the connection is cut. */
export async function* readEvents<T extends object = ApiEvent>(response: Response): AsyncGenerator<T> {
  const reader = response.body?.getReader()
  if (!reader) return
  const decoder = new TextDecoder()
  let pending = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    const lines = (pending + decoder.decode(value, { stream: true })).split("\n")
    pending = lines.pop() ?? ""
    for (const line of lines) if (line.startsWith("data: ")) yield JSON.parse(line.slice(6)) as T
  }
}
