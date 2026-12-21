/**
 * Calls to Brújula's contracts on Stellar mainnet, from the browser, through
 * a Soroban RPC.
 *
 * Reads are simulations: nothing is signed or sent. A write is built for the
 * signer's own account, simulated and assembled by the RPC (which adds the
 * resource fee and the authorization the contract asks for), signed by the
 * person's wallet, sent, and followed until the ledger takes it. Brújula's
 * servers never see the transaction.
 */

import { Account, BASE_FEE, Contract, TransactionBuilder, rpc, scValToNative, type xdr } from "stellar-sdk-17"
import { MAINNET } from "@/lib/mainnet/config"

/** Gets an unsigned transaction's XDR and returns it signed. */
export type Signer = (unsignedXdr: string) => Promise<string>

export interface Invoked {
  hash: string
  /** The function's return value as a native value (bigint for i128/u64). */
  returnValue: unknown
}

let server: rpc.Server | null = null
function rpcServer(): rpc.Server {
  server ??= new rpc.Server(MAINNET.rpcUrl)
  return server
}

function build(source: Account, contractId: string, method: string, args: xdr.ScVal[], fee: string = BASE_FEE) {
  return new TransactionBuilder(source, {
    fee,
    networkPassphrase: MAINNET.passphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(300)
    .build()
}

/**
 * Reads a contract function by simulating it. `source` only frames the
 * simulation: any existing account works, and it is never charged.
 */
export async function readContract(
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  source: string,
): Promise<unknown> {
  const simulated = await rpcServer().simulateTransaction(build(new Account(source, "0"), contractId, method, args))
  if (rpc.Api.isSimulationError(simulated)) throw new ContractCallError(simulated.error)
  const value = simulated.result?.retval
  return value ? scValToNative(value) : undefined
}

/**
 * Invokes a contract function as `source`, signed by `sign`, and waits for the
 * result. A call the contract refuses fails at simulation, before the wallet
 * is asked to sign. `onSent` gets the hash as soon as the network has it.
 */
export async function invokeContract(
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  source: string,
  sign: Signer,
  onSent?: (hash: string) => void,
): Promise<Invoked> {
  const server = rpcServer()
  const [account, fee] = await Promise.all([server.getAccount(source), inclusionFee(server)])
  let prepared
  try {
    prepared = await server.prepareTransaction(build(account, contractId, method, args, fee))
  } catch (error) {
    throw new ContractCallError(error instanceof Error ? error.message : String(error))
  }
  const signed = TransactionBuilder.fromXDR(await sign(prepared.toXDR()), MAINNET.passphrase)
  const sent = await server.sendTransaction(signed)
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    // txInsufficientBalance (no XLM left for the fee), txBadAuth, txTooLate…
    const code = sent.errorResult?.result.type ?? sent.status
    throw new Error(`The network refused the transaction (${code})`)
  }
  onSent?.(sent.hash)
  const done = await server.pollTransaction(sent.hash, {
    attempts: 40,
    sleepStrategy: () => 1500,
  })
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Transaction ${sent.hash} ended as ${done.status}`)
  }
  return {
    hash: sent.hash,
    returnValue: done.returnValue ? scValToNative(done.returnValue) : undefined,
  }
}

/** A contract refused the call; `code` is its error number, when it gave one. */
export class ContractCallError extends Error {
  readonly code: number | null
  constructor(message: string) {
    super(message)
    this.name = "ContractCallError"
    this.code = contractErrorCode(message)
  }
}

/** The `#n` of `Error(Contract, #n)` in a simulation error, or null. */
export function contractErrorCode(message: string): number | null {
  const found = /Error\(Contract, #(\d+)\)/.exec(message)
  return found ? Number(found[1]) : null
}

/** The most an inclusion fee may reach, in stroops (0.01 XLM). */
const MAX_INCLUSION_FEE = 100_000

/**
 * The inclusion fee to offer, in stroops: twice what 99% of recent Soroban
 * transactions paid, never below the network minimum nor above
 * MAX_INCLUSION_FEE. When mainnet is busy, a transaction offering the minimum
 * is left out of the ledger and dropped without the RPC saying so.
 */
export function inclusionFeeFrom(p99: string | undefined): string {
  const paid = Number(p99)
  const offer = Number.isFinite(paid) ? paid * 2 : 0
  return String(Math.min(Math.max(Number(BASE_FEE), offer), MAX_INCLUSION_FEE))
}

async function inclusionFee(server: rpc.Server): Promise<string> {
  try {
    return inclusionFeeFrom((await server.getFeeStats()).sorobanInclusionFee.p99)
  } catch {
    return BASE_FEE
  }
}
