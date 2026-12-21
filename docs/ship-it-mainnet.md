# Ship It · Brújula en Stellar Mainnet

El verificador de Brújula permite certificar una entrega y comprobar después que el archivo recibido coincide con el que se evaluó. El contrato **Evidence Attestation** conserva la cuenta del agente, el SHA-256 del archivo, el veredicto y la fecha del registro. El archivo permanece en el navegador. Esta certificación no libera pagos.

**Estado de la evidencia pública**
El frontend y el contrato se probaron localmente. Quedan pendientes la dirección del contrato desplegado y los cinco comprobantes de Mainnet. Una simulación no cuenta como transacción.

## Las cinco funciones desde el frontend

En el dashboard, abrir **Verificar → Certificar una entrega** en [`/verify/mainnet`](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/pages/verify/mainnet.astro#L9). La pantalla [`MainnetEvidence`](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/screens/mainnet-evidence.tsx#L226) crea un control por función. Cada fila llama a [`prepare(step, proof)`](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/screens/mainnet-evidence.tsx#L282) con los valores visibles. La última columna enlaza la invocación exacta en `src/lib/mainnet-evidence.ts`.

| Orden | Control en la pantalla | Función y propósito | Llamada del frontend |
| --- | --- | --- | --- |
| 1 | Consultar quién puede certificar | `attester()` devuelve la dirección autorizada. Compararla con la cuenta que firmará el paso 2. | [`contract.call("attester")` · línea 97](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L97) |
| 2 | Registrar el hash de la entrega y el veredicto | `attest(task_id, agent, evidence_hash, passed)` guarda una sola certificación por tarea. Solo puede firmarla la cuenta certificadora. El identificador y el veredicto son públicos e irreversibles. | [`contract.call("attest", …)` · línea 99](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L99) |
| 3 | Recuperar el registro completo | `get_attestation(task_id)` devuelve agente, hash, veredicto y hora de registro, o ausencia si la tarea aún no fue certificada. | [`contract.call("get_attestation", …)` · línea 101](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L101) |
| 4 | Comprobar si la entrega fue aprobada | `has_passing_attestation(task_id)` devuelve verdadero únicamente si existe una certificación aprobada. Para distinguir una entrega rechazada de una ausente, usar el paso 3. | [`contract.call("has_passing_attestation", …)` · línea 103](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L103) |
| 5 | Comparar el archivo con el hash registrado | `matches_evidence(task_id, evidence_hash)` compara el [SHA-256 calculado en el navegador](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/screens/mainnet-evidence.tsx#L208) con el registrado. La integridad del archivo es independiente del veredicto. | [`contract.call("matches_evidence", …)` · línea 105](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L105) |

## Coordinación con quien despliega

- La [versión de referencia](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/contracts/evidence-attestation/src/lib.rs#L72) adapta [el contrato de Brújula](https://github.com/brujulalatam/backend/blob/7e557fc2288840adfc549facc76126b1968e6d6c/contracts/evidence-attestation/src/lib.rs). El constructor fija la cuenta certificadora al desplegar y exige su autorización. Si quien despliega y quien certifica son personas distintas, coordinar esa autorización. El constructor no cuenta entre las cinco invocaciones.
- El [WASM probado](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/contracts/evidence-attestation/evidence_attestation.wasm) tiene SHA-256 `79485d27efe65c74fe06a7752997c0dd99c4ec184d4bb3ac33b7002aa2a44915`. El frontend verifica el código desplegado antes de simular. Si el equipo compila otra versión, verificar que conserve la interfaz, revisar el binario y configurar su hash de confianza en `PUBLIC_ATTESTATION_WASM_SHA256`.
- Compartir la dirección pública del contrato (`C…`) y de la cuenta certificadora (`G…`). La dirección del contrato puede pegarse en la pantalla o fijarse en `PUBLIC_ATTESTATION_CONTRACT` antes de iniciar el dashboard. No se requieren claves privadas en el repositorio.

## Probar sin gastar XLM

Con Node.js 22.23.4 o superior, desde la raíz del dashboard, ejecutar

```sh
npm ci
npm run dev:mainnet
```

Abrir [el verificador local](http://127.0.0.1:3014/verify/mainnet). Este comando fuerza el modo **Solo simulación**, sin firma ni envío. Para simular contra la red se necesita un contrato ya desplegado. Cada simulación es independiente y no persiste cambios. Simular el paso 2 no crea un registro para los pasos 3 a 5.

Para probar sin contrato desplegado, ejecutar estas pruebas locales. La primera comprueba las cinco operaciones sin firmar y sus controles de interfaz. La segunda ejecuta el [WASM en el entorno de pruebas Soroban](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/contracts/evidence-attestation/src/test.rs#L189) con autorización simulada.

```sh
npm run test -- src/lib/mainnet-evidence.test.ts src/screens/mainnet-evidence.test.tsx
cargo test --locked --manifest-path contracts/evidence-attestation/Cargo.toml
```

## Obtener los cinco comprobantes después del despliegue

1. Solo con autorización para gastar XLM, iniciar el frontend con `PUBLIC_ATTESTATION_SIGNING=1 npm run dev:attestation`. Si el servidor anterior sigue activo, detenerlo primero. Conectar Cosmos Pay o Freighter en Mainnet y comprobar el contrato y la cuenta certificadora.
2. Elegir un identificador público de tarea nuevo y conservarlo durante el recorrido. En la demo, la misma cuenta puede actuar como agente y certificadora. Usar la [entrega de ejemplo](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/public/contracts/brujula-delivery.md) cuyo SHA-256 es `9dcff04f07eab014d1ff0e4a161d95d474ac5bc98383288c81291e5a888c482f`. Revisar el archivo antes de elegir el veredicto.
3. Seguir el orden de la tabla. En cada fila pulsar **Simular**, revisar el resultado y la comisión máxima, y elegir **Revisar y firmar** una sola vez. Esperar la confirmación antes de avanzar. Las cuatro consultas también requieren una transacción propia para la misión. La pantalla limita la suma local de comisiones máximas por cuenta a 0,30 XLM en ese navegador.
4. El frontend [simula y prepara una operación](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L121-L124), [solicita la firma](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L183), [envía el sobre firmado](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L199) y [comprueba el hash tras la confirmación](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/lib/mainnet-evidence.ts#L153-L157). Si queda pendiente, usar **Consultar estado** antes de volver a firmar.
5. Copiar el enlace del contrato y los cinco enlaces del [historial de transacciones](https://github.com/brujulalatam/dashboard/blob/6f01b46fbdb4cf058ab85c0d542667c21df8e30e/src/screens/mainnet-evidence.tsx#L246). Revisar en Stellar Expert que cada hash sea distinto, esté confirmado en `public` e invoque la función correspondiente del mismo contrato. No contar el despliegue, los intentos fallidos ni las simulaciones.

| Evidencia para entregar | Enlace de Stellar Expert · public |
| --- | --- |
| Contrato Evidence Attestation | Pendiente de despliegue |
| 1 · attester | Pendiente |
| 2 · attest | Pendiente |
| 3 · get_attestation | Pendiente |
| 4 · has_passing_attestation | Pendiente |
| 5 · matches_evidence | Pendiente |
