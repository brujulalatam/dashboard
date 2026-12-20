import { afterEach, expect, it, vi } from "vitest";
import { displayPrice, mergeCatalogue, readRegistry } from "@/lib/registry";
import { record, registry } from "@/test/registry-fixture";

afterEach(() => vi.unstubAllGlobals());

const config = { network: "testnet", registry_contract: registry };
function responses(...values: unknown[]) {
  const fetch = vi.fn(async () => Response.json(values.shift()));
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

it("follows registry offsets until count is reached", async () => {
  const fetch = responses(
    config,
    ...["one", "two"].map((id, start) => ({
      registry_contract: registry,
      start,
      count: 2,
      agents: [record(id)],
    })),
  );
  expect((await readRegistry(signal)).agents).toHaveLength(2);
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringContaining("start=1&limit=50"),
    expect.anything(),
  );
});

it("stops on an empty page before count", async () => {
  responses(config, {
    registry_contract: registry,
    start: 0,
    count: 1,
    agents: [],
  });
  await expect(readRegistry(signal)).rejects.toThrow("Invalid registry page");
});

it("rejects other networks and mismatched detail responses", async () => {
  responses({ ...config, network: "mainnet" }, config, {
    agent: record("other"),
  });
  await expect(readRegistry(signal)).rejects.toThrow(
    "Invalid Registry configuration",
  );
  await expect(readRegistry(signal, "one")).rejects.toThrow("Unexpected agent");
});
