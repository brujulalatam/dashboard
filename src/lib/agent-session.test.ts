import { afterEach, expect, it, vi } from "vitest"
import { agentAccess, forgetRemote, invalidateAccess } from "@/lib/agent-session"

const current = async () => "alice"
const issue = () => ({ token: "access", expires_in: 3600 })
afterEach(() => {
  forgetRemote()
  vi.useRealTimers()
})

it("shares a single login between simultaneous requests and across page module reloads", async () => {
  const exchange = vi.fn(async () => issue())
  await Promise.all([agentAccess("alice", current, exchange), agentAccess("alice", current, exchange)])
  vi.resetModules()
  const nextPage = await import("@/lib/agent-session")
  expect(await nextPage.agentAccess("alice", current, exchange)).toBe("access")
  expect(exchange).toHaveBeenCalledTimes(1)
  expect(localStorage.length).toBe(0)
})

it("renews only inside the final 30 seconds, without extending the original lifetime", async () => {
  vi.useFakeTimers()
  const exchange = vi.fn(async () => issue())
  await agentAccess("alice", current, exchange)
  vi.advanceTimersByTime(3569999)
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(2)
})

it("never reuses access for a different account or after logout", async () => {
  const exchange = vi.fn(async () => issue())
  await agentAccess("alice", current, exchange)
  await expect(agentAccess("alice", async () => "bob", exchange)).rejects.toThrow("account")
  await agentAccess("alice", current, exchange)
  await agentAccess("bob", async () => "bob", exchange)
  forgetRemote()
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(4)
})

it("does not restore a session after disconnect during a signature prompt", async () => {
  const exchange = async () => {
    forgetRemote()
    return issue()
  }
  await expect(agentAccess("alice", current, exchange)).rejects.toThrow("account")
  expect(sessionStorage.length).toBe(0)
})

it("discards a rejected token without invalidating a newer login", async () => {
  const exchange = vi.fn(async () => issue())
  await agentAccess("alice", current, exchange)
  invalidateAccess("old")
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(1)
  invalidateAccess("access")
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(2)
})

it("recovers from cancellation and malformed storage", async () => {
  const exchange = vi.fn(async () => issue())
  await expect(
    agentAccess("alice", current, async () => {
      throw Error("cancel")
    }),
  ).rejects.toThrow("cancel")
  await agentAccess("alice", current, exchange)
  sessionStorage.setItem(sessionStorage.key(0)!, "invalid")
  await agentAccess("alice", current, exchange)
  expect(exchange).toHaveBeenCalledTimes(2)
})
