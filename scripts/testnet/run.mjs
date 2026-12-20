import assert from "node:assert/strict"
import { randomBytes, createHash } from "node:crypto"
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  Keypair,
  Account,
  Operation,
  TransactionBuilder,
  Asset,
  rpc,
  authorizeEntry,
  inspectAuthEntry,
} from "@stellar/stellar-sdk"
const {
  asset,
  escrow,
  registry,
  preflight,
  networkPassphrase,
  server,
  submit,
  transaction,
  call,
  read,
  sleep,
} = await import(new URL("network.mjs", import.meta.url))
const { deliver } = await import(new URL("../local-evidence.mjs", import.meta.url))
const { inspectEvidence, parseEvidence, decodeZip } = await import(
  new URL("../../src/lib/evidence.ts", import.meta.url)
)
const reportDir = new URL("../../testnet-report/", import.meta.url)
const pub = (k) => k.publicKey()
const units = 1000000n
const now = () => Math.floor(Date.now() / 1000)
const roles = ["client", "owner", "payout", "delivery", "second", "other", "arbiter", "caller"]
async function main() {
  await preflight()
  if (!process.argv.includes("--execute")) return
  const resume = process.argv.find((v) => v.startsWith("--resume="))?.slice(9)
  if (resume && !/^brujula-run-[a-zA-Z0-9]+$/.test(resume)) throw Error("Invalid run")
  const dir = resume ? join(tmpdir(), resume) : mkdtempSync(join(tmpdir(), "brujula-run-"))
  const file = join(dir, "keys.json")
  const state = join(dir, "state.json")
  const keys = resume
    ? JSON.parse(readFileSync(file, "utf8"))
    : Object.fromEntries(roles.map((r) => [r, Keypair.random().secret()]))
  if (!resume) writeFileSync(file, JSON.stringify(keys), { mode: 0o600, flag: "wx" })
  const acc = Object.fromEntries(roles.map((r) => [r, Keypair.fromSecret(keys[r])]))
  const { client, owner, payout, delivery, second, other, arbiter, caller } = acc
  const report = resume
    ? JSON.parse(readFileSync(state, "utf8"))
    : {
        run: randomBytes(5).toString("hex"),
        network: "testnet",
        escrow,
        registry,
        client: pub(client),
        steps: {},
        tasks: {},
        results: {},
      }
  const id = report.run
  console.log("Testnet run", id, dir.split("/").pop())
  mkdirSync(reportDir, { recursive: true })
  function save() {
    const json = JSON.stringify(report, (_, v) => (typeof v === "bigint" ? String(v) : v), 2) + "\n"
    writeFileSync(state, json)
    writeFileSync(new URL("report.json", reportDir), json)
  }
  save()
  async function step(label, fn) {
    if (report.steps[label]) return
    const tx = await fn()
    report.steps[label] = tx
    console.log(label, tx)
    save()
  }
  const account = async (k) => server.getAccount(pub(k))
  const A = "e2e-" + id + "-a",
    B = "e2e-" + id + "-b"
  const assetTrust = (k) => Operation.changeTrust({ source: pub(k), asset })
  if (resume && !report.steps.setup) {
    const r = await fetch(
      "https://horizon-testnet.stellar.org/accounts/" + pub(client) + "/transactions?order=desc&limit=2",
    )
    if (r.ok) {
      const setup = (await r.json())._embedded.records.find(
        (v) => v.successful && v.source_account === pub(client) && v.operation_count === 10,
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
  async function invoke(address, fn, params, source, extra) {
    const tx = transaction(await account(source), call(address, fn, params))
    const sim = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(sim)) throw Error(fn + " " + sim.error.slice(0, 350))
    const prepared = rpc.assembleTransaction(tx, sim).build()
    if (extra) {
      const op = prepared.operations[0]
      for (let i = 0; i < op.auth.length; i++) {
        const info = inspectAuthEntry(op.auth[i])
        if (info.credentialType === "sourceAccount") continue
        assert.equal(info.address, pub(extra))
        op.auth[i] = await authorizeEntry(op.auth[i], extra, sim.latestLedger + 90, networkPassphrase)
      }
      const signed = new TransactionBuilder(
        new Account(pub(source), String(BigInt(prepared.sequence) - 1n)),
        { networkPassphrase, fee: String(Number(sim.minResourceFee) + 100000) },
      )
        .setSorobanData(sim.transactionData.build())
        .setTimeout(120)
        .addOperation(Operation.invokeHostFunction({ func: op.func, auth: op.auth }))
        .build()
      signed.sign(source)
      return submit(signed)
    }
    prepared.sign(source)
    return submit(prepared)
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
            url: "https://example.invalid/testnet",
            capabilities: ["research"],
            model_tier: "SONNET",
            max_tokens: 4096,
          },
        },
        owner,
      ),
    )
  }
  await scenarios()
  async function scenarios() {
    report.agents = [A, B]
    const plan = {
      refund: "Refunded",
      review: "Released",
      approval: "Released",
      dispute: "Resolved",
      team: "Released",
      mutual: "Resolved",
    }
    async function validate(name) {
      const task_id = "v2-" + id + "-" + name
      report.tasks[name] = task_id
      const team =
        name === "team"
          ? [
              [A, delivery],
              [B, second],
            ]
          : [[A, delivery]]
      const params = {
        client: pub(client),
        task_id,
        shares: team.map(([handle]) => ({ handle, amount: units })),
        deadline: BigInt(now() + (name === "refund" ? 100 : 3600)),
        review_window: BigInt(name === "review" ? 60 : 3600),
        arbiter: pub(arbiter),
      }
      const run = (fn, k, values = {}, extra) =>
        step(name + "-" + fn, () => invoke(escrow, fn, { task_id, ...values }, k, extra))
      await run("create_escrow", client, params)
      if (name === "refund") return
      for (const [handle, key] of team) {
        const path = new URL(name + "-" + handle, reportDir)
        const saved = new URL(path.href + ".json")
        const created = existsSync(saved)
          ? JSON.parse(readFileSync(saved, "utf8")).created_at
          : new Date().toISOString()
        const evidence = deliver(
          task_id,
          { handle, delivery_key: pub(key) },
          JSON.stringify({
            task_id,
            agent: handle,
            scenario: name,
            result: "Brújula · Testnet integration check",
          }),
          created,
          escrow,
        )
        writeFileSync(saved, evidence.json)
        const zip = decodeZip(evidence.zip)
        writeFileSync(new URL(path.href + ".zip"), zip)
        if (name === "approval") {
          const modified = zip.slice()
          modified[42] ^= 1
          writeFileSync(new URL("altered.zip", reportDir), modified)
        }
        await step(name + "-submit-" + handle, () =>
          invoke(
            escrow,
            "submit",
            { task_id, handle, evidence_hash: Buffer.from(evidence.evidence_hash, "hex") },
            key,
          ),
        )
      }
      if (name === "approval") await run("approve", client)
      if (name === "team") await run("settle_team", client)
      if (name === "dispute") {
        await run("reject", client, {
          reason: createHash("sha256").update("Testnet review: example missing citation").digest(),
        })
        await run("arbitrate", arbiter, { client_amount: 400000n })
      }
      if (name === "mutual") await run("settle_mutual", client, { client_amount: 500000n }, owner)
    }
    for (const name of Object.keys(plan)) await validate(name)
    for (const name of ["refund", "review"]) {
      const task_id = report.tasks[name]
      const order = await read(escrow, "escrow", { task_id })
      const end = Number(name === "refund" ? order.deadline : order.submitted_at + order.review_window)
      if (now() < end + 10) await sleep((end + 10 - now()) * 1000)
      const fn = name === "refund" ? "refund_expired" : "release_after_review"
      await step(name + "-" + fn, () => invoke(escrow, fn, { task_id }, caller))
    }
    for (const [name, expected] of Object.entries(plan)) {
      const task_id = report.tasks[name]
      const order = await read(escrow, "escrow", { task_id })
      assert.equal(order.status[0], expected)
      const verified = []
      for (const p of order.payees) {
        if (name === "refund") {
          assert(!p.evidence)
          continue
        }
        const path = new URL(name + "-" + p.handle, reportDir)
        const document = parseEvidence(readFileSync(new URL(path.href + ".json"), "utf8"))
        const zip = readFileSync(new URL(path.href + ".zip"))
        const anchor = Buffer.from(p.evidence).toString("hex")
        const check = await inspectEvidence(document, anchor, zip)
        assert(check.matches)
        const signed = await server.getTransaction(report.steps[name + "-submit-" + p.handle])
        const tx = TransactionBuilder.fromXdr(signed.envelopeXdr, networkPassphrase)
        const signer = p.handle === A ? delivery : second
        assert.equal(tx.source, pub(signer))
        assert.equal(document.agent.delivery_key, pub(signer))
        assert(tx.signatures.some((s) => signer.verify(tx.hash(), s.toXdrObject().signature)))
        if (name === "approval")
          assert(
            !(await inspectEvidence(document, anchor, readFileSync(new URL("altered.zip", reportDir))))
              .matches,
          )
        verified.push({ handle: p.handle, anchor, signature: pub(signer) })
      }
      report.results[name] = { status: expected, verified }
      save()
    }
    report.reputation = await Promise.all([A, B].map((handle) => read(registry, "reputation", { handle })))
    save()
    assert.deepEqual(
      report.reputation.map((r) => [r.completed, r.refunded, r.disputed]),
      [
        [4, 1, 1],
        [1, 0, 0],
      ],
    )
    for (const handle of [A, B])
      await step("deactivate-" + handle, () =>
        invoke(registry, "set_active", { handle, active: false }, owner),
      )
    report.finished = new Date().toISOString()
    save()
    unlinkSync(file)
    console.log("Testnet validation complete", id)
  }
}
main().catch((e) => {
  console.error(e.message?.slice(0, 500), e.stack?.split("\n").slice(1, 10))
  process.exitCode = 1
})
