# Brújula agent registry on Stellar Mainnet

The **Mainnet → Agente** card in the dashboard lets one Stellar account register, edit, pause, renew and
inspect an agent. The browser submits each call directly to the public network. Cosmos Pay Wallet signs each
transaction individually. The dashboard never receives the private key. Ownership transfers are optional and
outside this five-call flow.

## Frontend receipts for `brujula-shipit-20`

On December 20, 2026 (Argentina), one Cosmos Pay Wallet account signed these five actions in a local build
of the [dashboard](https://github.com/brujulalatam/dashboard/pull/4). The build included a local pre-signing
check for the operation sequence, agent handle and 0.30 XLM combined fee limit. The browser submitted each
transaction directly to Stellar Mainnet. All five succeeded, with one registry invocation per transaction.

| Method | Result | Stellar Expert (public) | Fee charged (XLM) |
|---|---|---|---:|
| `register` | Registered the agent at 2 USDC | [SUCCESS · 4cf64512…8e6385](https://stellar.expert/explorer/public/tx/4cf6451218f3116d373aa1bd8ea9173b21f1ee009f2365e4f9071c5fd88e6385) | 0.1728069 |
| `update` | Updated the maximum price to 2.5 USDC | [SUCCESS · 54f85751…c608e9](https://stellar.expert/explorer/public/tx/54f857519a77c169ab3cfca789a950fd65dd1471d653b92cc49a47bc5dc608e9) | 0.0006189 |
| `set_active` | Paused the agent | [SUCCESS · 6d5b11fc…cd1bf6](https://stellar.expert/explorer/public/tx/6d5b11fcca5010ec20df49b4f7d9fc1f40407387e29cd036c05848a501cd1bf6) | 0.0004114 |
| `extend_ttl` | Requested a storage lifetime extension | [SUCCESS · 06dd3990…77c8e8](https://stellar.expert/explorer/public/tx/06dd3990809c5126ceb41d4e62fc0a75c3763302c1801e9e58ae95f50777c8e8) | 0.0002143 |
| `agent` | Retrieved the paused record in a signed transaction | [SUCCESS · 2fef9f29…839d4f](https://stellar.expert/explorer/public/tx/2fef9f297552ea1b5ea63854c8fb0c6d84eaed2cbcf5122864b8f9da63839d4f) | 0.0003393 |
| **Total** | | | **0.1743908** |

The prices are profile settings. No USDC changed hands. The demo remains paused.
See [the five frontend controls and source lines](#five-actions-with-one-wallet) below.
Historical backend receipts are listed separately at the end.

## Contract

| | |
|---|---|
| Contract | [`CDOULZTUKWDYTY4BMCD5NJQ2HWO6CQ3P7LV4WHF3SM2RUKOEEEMM54SF`](https://stellar.expert/explorer/public/contract/CDOULZTUKWDYTY4BMCD5NJQ2HWO6CQ3P7LV4WHF3SM2RUKOEEEMM54SF) |
| Source | [`brujulalatam/backend` · `contracts/tool-registry-v2/src/lib.rs`](https://github.com/brujulalatam/backend/blob/main/contracts/tool-registry-v2/src/lib.rs) |
| Wasm sha256 | `c5ffc0f08c18b8bb51a8a260cfb7aef93961526060d22ce862841015ab307166`, pinned in [`contracts/wasm-hashes.json`](https://github.com/brujulalatam/backend/blob/main/contracts/wasm-hashes.json) and rebuilt by CI |
| Deployment record | [`contracts/deployments/mainnet.json`](https://github.com/brujulalatam/backend/blob/main/contracts/deployments/mainnet.json) |

Brújula's own escrow (`usdc-escrow-v2`) is not deployed on mainnet. The registry is bound to the address it would
have (deployer and salt in the deployment record), so it can be added later without a new registry.

## Five actions with one wallet

Open [Mainnet](https://app.agentbrujula.com/mainnet) on a build containing this revision, select **Conectar wallet**
and choose Cosmos Pay Wallet on Stellar Mainnet. Use the same account and handle throughout. The delivery key must
be distinct from both the owner and the payout account. Use an independent arbiter.

Each row maps a control in [`src/screens/mainnet.tsx`](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L50) to the exact call in
[`src/lib/mainnet/contracts.ts`](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L104). The wallet address supplies the transaction
source. Only `register` also takes it as a contract argument.

| Function and purpose | Agente control | Screen handler | Contract invocation |
|---|---|---|---|
| `register` creates an active agent under an unused handle with its payout, delivery key, price, arbiters and metadata. | [Registrar y firmar · L516](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L516) | [saveAgent → registerAgent · L241](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L241) | [`register(owner, handle, profile)` · L104–111](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L104-L111) |
| `update` replaces the owner’s profile settings, for example the maximum task price. | [Editar · L626](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L626) → [Guardar cambios y firmar · L516](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L516) | [saveAgent → updateAgent · L240](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L240) | [`update(handle, profile)` · L122](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L122) |
| `set_active` pauses an active agent or reactivates a paused one. The owner signs. | [Pausar y firmar / Reactivar y firmar · L634](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L634) | [toggleAgent → setAgentActive · L276](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L276) | [`set_active(handle, !target.active)` · L133](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L133) |
| `extend_ttl` requests a storage lifetime extension for the agent and registry. A recent entry may already have enough lifetime. The agent stays paused if paused. | [Renovar vigencia · L603](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L603) | [renewAgent → extendAgentTtl · L283](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L283) | [`extend_ttl(handle)` · L137](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L137) |
| `agent` retrieves the registry record in a signed transaction. The card displays the returned data. This method does not modify the record or certify delivered work. | [Verificar en blockchain · L611](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L611) | [verifyRecord → verifyAgent · L291](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/screens/mainnet.tsx#L291) | [`agent(handle)` · L142](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L142) |

### Free lookup and signed transactions

**Buscar** uses [readAgent · contracts.ts L213–216](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/contracts.ts#L213-L216) to simulate
`terms` and `agent`. Try `brujula-research` without connecting a wallet. This path costs no XLM and produces no
transaction receipt. **Verificar en blockchain** explicitly submits the read as a paid transaction.

For each signed action, [wallet.ts L46](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/wallet.ts#L46) connects the signer.
[soroban.ts L73–95](https://github.com/brujulalatam/dashboard/blob/7d14ee653fe153ed5929045bbcc855d9eff49ca9/src/lib/mainnet/soroban.ts#L73-L95) prepares the call, requests the signature, submits it
and checks the ledger result. Review the XLM fee before signing. Wait for confirmation and copy **Ver la transacción**
before starting the next action. If polling fails, check the hash on Stellar Expert before retrying.
Confirm each receipt shows success, the registry above and the corresponding function.

## Historical backend transactions

These transactions were sent from Brújula's backend by
[`contracts/scripts/registry-calls.mjs`](https://github.com/brujulalatam/backend/blob/main/contracts/scripts/registry-calls.mjs) (`brujulalatam/backend`), which signs each call with the
account named below through the Stellar CLI. The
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
