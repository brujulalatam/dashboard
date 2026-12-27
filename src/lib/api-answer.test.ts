import { ApiError, callApi, isAbort, readAnswer } from "@/lib/api-answer"
import { errorText } from "@/lib/api-error-text"
import { readEvents } from "@/lib/api-events"
import { eventText } from "@/lib/hire-events"
import { en } from "@/lib/i18n/en"
import { es } from "@/lib/i18n/es"
import { translate } from "@/lib/i18n/translate"
import { ok, refusal } from "@/test/answers"

const t = (key: Parameters<typeof translate>[1], values?: Parameters<typeof translate>[2]) => translate("es", key, values)
const answering = (response: () => Response) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response())

describe("callApi", () => {
  it("sends the body as JSON and gives what the answer carries", async () => {
    const send = answering(() => ok({ id: 1 }, 201))
    expect(await callApi("http://api/x", { method: "POST", body: { a: 1 }, headers: { Authorization: "Bearer t" } }, send)).toEqual({ id: 1 })
    expect(send.mock.lastCall![1]).toMatchObject({
      method: "POST",
      body: '{"a":1}',
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer t" },
    })
    await callApi("http://api/x", {}, send)
    expect(send.mock.lastCall![1]!.headers).not.toHaveProperty("Content-Type")
  })

  it("keeps the status, the code and the data of a refusal", async () => {
    const send = answering(() => refusal(401, "wallet_session_expired", { a: 1 }))
    const error = await callApi("http://api/x", {}, send).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401, code: "wallet_session_expired", data: { a: 1 }, unauthorized: true })
  })

  it.each([
    [429, "too_many_requests"],
    [502, "unreachable"],
    [500, "internal_error"],
    [200, "internal_error"],
  ])("a %i that is not in our form is %s", async (status, code) => {
    await expect(readAnswer(new Response("<html>", { status }))).rejects.toMatchObject({ status, code })
  })

  it("a network that fails is unreachable; a page that stopped waiting is not a failure", async () => {
    await expect(callApi("http://api/x", {}, async () => { throw new TypeError("Failed to fetch") })).rejects.toMatchObject({ status: 0, code: "unreachable" })
    const stopped = await callApi("http://api/x", {}, async () => { throw new DOMException("", "AbortError") }).catch((error: unknown) => error)
    expect(isAbort(stopped)).toBe(true)
  })
})

it("events are read however the network cuts them", async () => {
  const chunks = [': ping\n\ndata: {"type":"log","mess', 'age":"a"}\n\ndata: {"type":"com', 'plete"}\n\n']
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  })
  const seen: unknown[] = []
  for await (const event of readEvents(new Response(body))) seen.push(event)
  expect(seen).toEqual([{ type: "log", message: "a" }, { type: "complete" }])
})

describe("what a failure says on screen", () => {
  it("is translated by its code, and never the API's own sentence", () => {
    expect(errorText(new ApiError(429, "plan_limit_reached", "English"), t)).toBe(es["api.error.plan_limit"])
    expect(errorText(new ApiError(409, "some_new_code", "English"), t)).toContain("some_new_code")
    expect(errorText(new ApiError(409, "some_new_code", "English"), t)).not.toContain("English")
  })

  it("keeps the words of the wallet", () => {
    expect(errorText(new Error("User rejected"), t)).toBe("User rejected")
  })

  it("has a sentence for every event of a job, in both languages", () => {
    const event = (type: string, code?: string) => ({ type, code, message: "English", data: null, at: "" }) as Parameters<typeof eventText>[0]
    for (const type of ["log", "progress", "tool_call", "complete"]) expect(eventText(event(type), t)).not.toContain("English")
    expect(eventText(event("error", "agent_failed"), t)).toBe(es["api.error.agent_failed"])
    expect(Object.keys(en).filter((key) => key.startsWith("api.error."))).toEqual(Object.keys(es).filter((key) => key.startsWith("api.error.")))
  })
})
