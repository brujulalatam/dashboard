/** Answers of the API for tests, in the form of every answer (`@/lib/api-answer`). */

export const ok = (data: unknown = null, status = 200): Response =>
  Response.json({ status, message: "OK", code: status === 201 ? "created" : "ok", data }, { status })

export const refusal = (status: number, code: string, data: unknown = null): Response =>
  Response.json({ status, message: "What went wrong, in English", code, data }, { status })

/** A page of a list with all there is. */
export const page = <T>(items: T[]) => ({ items, total: items.length, limit: 50, offset: 0 })

/** The events of a call that tells what happens as it happens. */
export const events = (...list: object[]): Response => new Response(list.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""))
