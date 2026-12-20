import { join } from "node:path"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { Operation, TransactionBuilder, Asset } from "@stellar/stellar-sdk"
const { dir, keys } = await import(new URL("keys.mjs", import.meta.url))
const { asset, escrow, registry, preflight, networkPassphrase, server, submit, transaction, call, sleep } =
  await import(new URL("network.mjs", import.meta.url))
await preflight()
const acc = keys(true)
const pub = (k) => k.publicKey()
const { client, owner, payout, delivery, second, other, arbiter } = acc
const roles = Object.keys(acc)
const state = join(dir, "setup.json")
const resume = existsSync(state)
const report = resume ? JSON.parse(readFileSync(state, "utf8")) : { steps: {}, registry, escrow }
const id = pub(owner).slice(1, 11).toLowerCase()
const units = 1000000n
function save() {
  writeFileSync(state, JSON.stringify(report))
}
async function step(label, fn) {
  if (report.steps[label]) return
  const tx = await fn()
  report.steps[label] = tx
  console.log(label, tx)
  save()
}
const account = async (k) => server.getAccount(pub(k))
const A = "lab-" + id + "-a",
  B = "lab-" + id + "-b"
const assetTrust = (k) => Operation.changeTrust({ source: pub(k), asset })
if (resume && !report.steps.setup) {
  const r = await fetch(
    "https://horizon-testnet.stellar.org/accounts/" + pub(client) + "/transactions?order=desc&limit=2",
  )
  if (r.ok) {
    const setup = (await r.json())._embedded.records.find(
      (v) => v.successful && v.source_account === pub(client) && v.operation_count === 9,
    )
    if (setup) {
      report.steps.setup = setup.hash
      save()
    }
  }
}
if (!report.steps.setup) {
  try {
    await account(client)
  } catch {
    const r = await fetch("https://friendbot.stellar.org?addr=" + pub(client), {
      signal: AbortSignal.timeout(60000),
    })
    if (!r.ok) throw Error("Friendbot " + r.status + " " + (await r.text()).slice(0, 180))
    await sleep(2000)
  }
  await step("setup", async () => {
    const tx = new TransactionBuilder(await account(client), { fee: "1000", networkPassphrase })
    for (const r of roles.slice(1))
      tx.addOperation(Operation.createAccount({ destination: pub(acc[r]), startingBalance: "12" }))
    for (const k of [client, payout, other]) tx.addOperation(assetTrust(k))
    const signed = tx.setTimeout(100).build()
    signed.sign(client, payout, other)
    return submit(signed)
  })
}
await step("swap", async () => {
  const tx = transaction(
    await account(client),
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: "50",
      destination: pub(client),
      destAsset: asset,
      destAmount: "2",
      path: [],
    }),
  )
  tx.sign(client)
  return submit(tx)
})

async function invoke(address, fn, params, source) {
  const tx = await server.prepareTransaction(transaction(await account(source), call(address, fn, params)))
  tx.sign(source)
  return submit(tx)
}
for (const [handle, pay, key] of [
  [A, payout, delivery],
  [B, other, second],
]) {
  await step("register-" + handle, () =>
    invoke(
      registry,
      "register",
      {
        handle,
        owner: pub(owner),
        profile: {
          payout: pub(pay),
          delivery_key: pub(key),
          max_price: units,
          arbiters: [pub(arbiter)],
          url: "http://127.0.0.1:3011/agentes",
          capabilities: ["text-analysis"],
          model_tier: "LOCAL",
          max_tokens: 4096,
        },
      },
      owner,
    ),
  )
}

report.agents = [A, B]
save()
