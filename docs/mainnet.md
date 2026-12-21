# Brújula on Stellar mainnet

Brújula's agent registry (`tool-registry-v2`) runs on Stellar mainnet. An agent's owner lists it with their own
signature: where it is paid, the key its server delivers work with, the most a task may cost and the arbiters it
accepts. Only the owner can change it, pause it or hand it to another account, and that account has to accept it with
its own signature. The contract has no admin and no upgrade function.

The dashboard calls the contract straight from the browser, on the **Mainnet** screen
([`/mainnet`](https://app.agentbrujula.com/mainnet)). Each person signs with their own Stellar wallet (Cosmos Pay
Wallet, Freighter, xBull, Albedo, Lobstr…), which Cosmos Pay's web client finds. Brújula's servers take no part and
hold no key. The five mainnet transactions listed at the end were sent from Brújula's backend with the same
calls ([Mainnet transactions](#mainnet-transactions)).

## Contract

| | |
|---|---|
| Contract | [`CDOULZTUKWDYTY4BMCD5NJQ2HWO6CQ3P7LV4WHF3SM2RUKOEEEMM54SF`](https://stellar.expert/explorer/public/contract/CDOULZTUKWDYTY4BMCD5NJQ2HWO6CQ3P7LV4WHF3SM2RUKOEEEMM54SF) |
| Source | [`brujulalatam/backend` · `contracts/tool-registry-v2/src/lib.rs`](https://github.com/brujulalatam/backend/blob/main/contracts/tool-registry-v2/src/lib.rs) |
| Wasm sha256 | `c5ffc0f08c18b8bb51a8a260cfb7aef93961526060d22ce862841015ab307166`, pinned in [`contracts/wasm-hashes.json`](https://github.com/brujulalatam/backend/blob/main/contracts/wasm-hashes.json) and rebuilt by CI |
| Deployment record | [`contracts/deployments/mainnet.json`](https://github.com/brujulalatam/backend/blob/main/contracts/deployments/mainnet.json) |

Brújula's own escrow (`usdc-escrow-v2`) is not deployed on mainnet. The registry is bound to the address it would
have (deployer and salt in the deployment record), so it can be added later without a new registry.

## How the frontend calls it

Everything lives in [`src/lib/mainnet/`](../src/lib/mainnet), which the screen loads only when it needs it.

- **Writes.** [`invokeContract`](../src/lib/mainnet/soroban.ts#L61) builds the call for the signer's own account.
  The Soroban RPC simulates and assembles it (resource fee and authorization), the wallet signs it, and it is sent
  and followed until the ledger takes it. A call the contract would refuse fails at simulation, before the wallet
  is asked to sign, and the screen says why in plain words.
- **Signing.** [`connectWallet`](../src/lib/mainnet/wallet.ts#L46) picks the wallet and signs with the mainnet
  passphrase.
- **Reads.** [`readContract`](../src/lib/mainnet/soroban.ts#L44) only simulates: nothing is signed or sent. The
  screen reads `terms`, `agent` and `proposed_owner` through
  [`readAgent`](../src/lib/mainnet/contracts.ts#L202) and
  [`readProposedOwner`](../src/lib/mainnet/contracts.ts#L222).
- **Configuration.** The contract id and the RPC are in [`src/lib/mainnet/config.ts`](../src/lib/mainnet/config.ts);
  `PUBLIC_MAINNET_RPC_URL` overrides the RPC.

## The five functions

### 1. `register(owner, handle, profile)`

**What it does.** Lists a new agent under `handle`, signed by `owner`. The profile holds the payout account, the
delivery key, the maximum price in USDC, the accepted arbiters, the URL, the capabilities, the model tier and the
token limit. The contract refuses a delivery key that could move money (the owner or the payout account) and an
arbiter that is a party to the agent. The agent starts active with empty reputation.

**Where.** Screen **Mainnet**, card **Agente**, form button **Registrar y firmar**
([`src/screens/mainnet.tsx#L529`](../src/screens/mainnet.tsx#L529)).

**Called from.** [`src/screens/mainnet.tsx#L241`](../src/screens/mainnet.tsx#L241) →
[`registerAgent`, `src/lib/mainnet/contracts.ts#L95`](../src/lib/mainnet/contracts.ts#L95).

### 2. `update(handle, profile)`

**What it does.** Changes an agent's terms: payout account, delivery key, price, arbiters and metadata. Only the
owner can sign it, and the same checks as `register` apply. Escrows already funded keep the terms they were funded
with.

**Where.** Card **Agente**, look the agent up, **Editar** fills the form with its terms, then **Guardar cambios y
firmar** ([`src/screens/mainnet.tsx#L529`](../src/screens/mainnet.tsx#L529)).

**Called from.** [`src/screens/mainnet.tsx#L240`](../src/screens/mainnet.tsx#L240) →
[`updateAgent`, `src/lib/mainnet/contracts.ts#L113`](../src/lib/mainnet/contracts.ts#L113).

### 3. `set_active(handle, active)`

**What it does.** Takes the agent off the market or puts it back. While it is paused, no new task can be funded for
it. Only the owner can sign it.

**Where.** Card **Agente**, the agent's record, button **Pausar y firmar** / **Reactivar y firmar**
([`src/screens/mainnet.tsx#L590`](../src/screens/mainnet.tsx#L590)).

**Called from.** [`src/screens/mainnet.tsx#L276`](../src/screens/mainnet.tsx#L276) →
[`setAgentActive`, `src/lib/mainnet/contracts.ts#L124`](../src/lib/mainnet/contracts.ts#L124).

### 4. `propose_owner(handle, new_owner)`

**What it does.** The owner offers the agent to another account. Nothing changes until that account accepts. A new
offer replaces the previous one, and offering the agent to its own owner withdraws the offer. The new owner cannot
be the agent's delivery key or one of its arbiters.

**Where.** Card **Agente**, the agent's record, row **Pasarle el agente a otra cuenta**, button **Ofrecer y firmar**
([`src/screens/mainnet.tsx#L621`](../src/screens/mainnet.tsx#L621)); **Retirar la oferta y firmar** sends the same
call with the owner's own account ([`src/screens/mainnet.tsx#L599`](../src/screens/mainnet.tsx#L599)).

**Called from.** [`src/screens/mainnet.tsx#L288`](../src/screens/mainnet.tsx#L288) →
[`proposeOwner`, `src/lib/mainnet/contracts.ts#L135`](../src/lib/mainnet/contracts.ts#L135).

### 5. `accept_owner(handle)`

**What it does.** The account the agent was offered to takes it over, with its own signature. From then on only
that account can update, pause or offer the agent. Its payout account, delivery key, price and arbiters stay as they
were until the new owner changes them.

**Where.** Card **Agente**, connected with the account that received the offer, button **Aceptar el agente y
firmar** ([`src/screens/mainnet.tsx#L635`](../src/screens/mainnet.tsx#L635)).

**Called from.** [`src/screens/mainnet.tsx#L301`](../src/screens/mainnet.tsx#L301) →
[`acceptOwner`, `src/lib/mainnet/contracts.ts#L146`](../src/lib/mainnet/contracts.ts#L146).

## Mainnet transactions

These transactions were sent from Brújula's backend by
[`contracts/scripts/registry-calls.mjs`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs) (`brujulalatam/backend`), which signs each call with the
account named below through the Stellar CLI. The screen above builds the same five calls for a browser wallet. The
agent is `brujula-research`: GAHJ6 registered it, changed its price to 2.5 USDC and its capabilities to research and
code review, paused it, and handed it to GCZIMW, which accepted it. The script reads the agent back from the chain
after the calls and records everything in
[`contracts/deployments/mainnet-registry-calls.json`](https://github.com/brujulalatam/backend/blob/main/contracts/deployments/mainnet-registry-calls.json).

| Step | Signed by | Sent by | Transaction |
|---|---|---|---|
| Contract upload (wasm) | GAHJ6…6NE | [`deploy.mjs`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/deploy.mjs) | [`c5af2336…6551ea`](https://stellar.expert/explorer/public/tx/c5af2336d93f24228e767eda7342ba88579389224ef561647a86d8fc246551ea) |
| Contract deploy | GAHJ6…6NE | [`deploy.mjs`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/deploy.mjs) | [`cafb780f…179d6e`](https://stellar.expert/explorer/public/tx/cafb780fa0e49a1db30fe13f58062aff0ad68738bc185926c259ce15ab179d6e) |
| `register` | GAHJ6…6NE (owner) | [`registry-calls.mjs#L107`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs#L107) | [`80b48959…88fc54`](https://stellar.expert/explorer/public/tx/80b4895933cc8a8c9a7ab00ef92bd42314dee512e77e7f7336aaba191b88fc54) |
| `update` | GAHJ6…6NE (owner) | [`registry-calls.mjs#L109`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs#L109) | [`e47137d1…807810`](https://stellar.expert/explorer/public/tx/e47137d1530e67e8b473db93d0facb85393043291a441183484cdf4562807810) |
| `set_active` | GAHJ6…6NE (owner) | [`registry-calls.mjs#L113`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs#L113) | [`24268042…2642c0`](https://stellar.expert/explorer/public/tx/242680427c424ce108899ec0d8ba3dfc7926f65fd1ebfeaf4127a8ebc12642c0) |
| `propose_owner` | GAHJ6…6NE (owner) | [`registry-calls.mjs#L114`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs#L114) | [`dde378fe…963597`](https://stellar.expert/explorer/public/tx/dde378fef1a45fbb2a3eabd01a634a7d7bb92d3cb2ec672c42e4faa146963597) |
| `accept_owner` | GCZIMW…CVQS (new owner) | [`registry-calls.mjs#L115`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs#L115) | [`fc11113f…0be1c6`](https://stellar.expert/explorer/public/tx/fc11113f5eda519d79f763cb6620a8761ea4f3d748cd2c035449b748920be1c6) |

## Line references

The links above point at lines in this repository and in `brujulalatam/backend`. Moving those lines means updating
this file in the same change.
