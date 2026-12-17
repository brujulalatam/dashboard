/**
 * The landing's request, handed over in the URL: it moves into the tab's
 * record, leaves the address bar, and is used once.
 */

import {
  REQUEST_KEY,
  groupForChip,
  readPendingRequest,
  takePendingPrompt,
  takeRequestFromUrl,
} from "@/lib/request-handoff"

beforeEach(() => {
  window.sessionStorage.clear()
  window.history.replaceState(null, "", "/agentes")
})

describe("takeRequestFromUrl", () => {
  test("keeps prompt and chip in the tab and takes them out of the URL", () => {
    window.history.replaceState(null, "", "/agentes?prompt=Compar%C3%A1%20%20tres%20billeteras&chip=Investigar&x=1#top")

    expect(takeRequestFromUrl()).toEqual({ prompt: "Compará tres billeteras", chip: "Investigar" })
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/agentes?x=1#top")
    expect(JSON.parse(window.sessionStorage.getItem(REQUEST_KEY)!)).toEqual({ prompt: "Compará tres billeteras", chip: "Investigar" })
  })

  test("either value may be missing", () => {
    window.history.replaceState(null, "", "/agentes?chip=Escribir")
    expect(takeRequestFromUrl()).toEqual({ prompt: "", chip: "Escribir" })
    expect(window.location.search).toBe("")
  })

  test("a URL without them changes nothing", () => {
    window.sessionStorage.setItem(REQUEST_KEY, JSON.stringify({ prompt: "older" }))
    expect(takeRequestFromUrl()).toBeNull()
    expect(readPendingRequest()).toEqual({ prompt: "older" })
  })
})

describe("takePendingPrompt", () => {
  test("hands the text over once", () => {
    window.sessionStorage.setItem(REQUEST_KEY, JSON.stringify({ prompt: "Escribí un artículo", chip: "Escribir" }))
    expect(takePendingPrompt()).toBe("Escribí un artículo")
    expect(takePendingPrompt()).toBe("")
  })

  test("ignores a broken record", () => {
    window.sessionStorage.setItem(REQUEST_KEY, "{not json")
    expect(takePendingPrompt()).toBe("")
  })
})

describe("groupForChip", () => {
  test("maps the landing chips in both languages", () => {
    expect(groupForChip("Investigar")).toBe("home.group.research")
    expect(groupForChip("Competitors")).toBe("home.group.research")
    expect(groupForChip("escribir")).toBe("home.group.writing")
    expect(groupForChip("Decidir")).toBe("home.group.technical")
    expect(groupForChip("Algo nuevo")).toBeNull()
    expect(groupForChip(undefined)).toBeNull()
  })
})
