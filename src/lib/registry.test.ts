import { afterEach, expect, it, vi } from "vitest";
import { displayPrice, mergeCatalogue, readRegistry } from "@/lib/registry";
import { ok } from "@/test/answers";
import { record, registry } from "@/test/registry-fixture";

afterEach(() => vi.unstubAllGlobals());

const config = { network: "testnet", registry_contract: registry };
function responses(...values: unknown[]) {
  const fetch = vi.fn(async () => ok(values.shift()));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const signal = new AbortController().signal;

it("keeps seven decimals and large amounts exact", () => {
  expect(displayPrice("1")).toBe("0.0000001");
  expect(displayPrice("27500000")).toBe("2.75");
  expect(displayPrice("90071992547409931")).toBe("9007199254.7409931");
});

it("requires a matching skill, active record and arbiter and filters test handles", () => {
  const skills = ["ok", "missing", "paused", "e2e-agent", "none"].map((id) => ({
    id,
    name: id,
    description: "",
  }));
  const rows = mergeCatalogue(skills, [
    record("ok"),
    record("paused", false),
    record("e2e-agent"),
    record("other"),
    { ...record("none"), arbiters: [] },
  ]);
  expect(rows).toHaveLength(5);
  expect(rows.filter((r) => r.available).map((r) => r.id)).toEqual(["ok"]);
  expect(rows.some((r) => r.id === "e2e-agent")).toBe(false);
});

it("follows the pages until it has every agent", async () => {
  const fetch = responses(
    config,
    ...["one", "two"].map((id, offset) => ({ items: [record(id)], total: 2, limit: 50, offset })),
  );
  expect((await readRegistry(signal)).agents).toHaveLength(2);
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringContaining("/api/v2/agents?limit=50&offset=1"),
    expect.anything(),
  );
});

it("stops on an empty page before the total", async () => {
  responses(config, { items: [], total: 1, limit: 50, offset: 0 });
  await expect(readRegistry(signal)).rejects.toThrow("Invalid registry page");
});

it("rejects other networks and mismatched detail responses", async () => {
  responses({ ...config, network: "mainnet" }, config, record("other"));
  await expect(readRegistry(signal)).rejects.toThrow(
    "Invalid Registry configuration",
  );
  await expect(readRegistry(signal, "one")).rejects.toThrow("Unexpected agent");
});
