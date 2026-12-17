/**
 * Spanish — the source dictionary.
 *
 * This file is the reference: `en.ts` is typed as `typeof es`, so a key added
 * here and forgotten there is a compile error rather than an English sentence
 * appearing in the middle of a Spanish page.
 *
 * Keys read `screen.thing`. Values may be a string or a string[]; a list is
 * for bulleted content, read with `tl()` instead of `t()`.
 *
 * What is deliberately absent: agent handles, contract addresses, hashes,
 * network names and model tiers. Those are identifiers, and translating an
 * identifier makes it wrong.
 */

export const es = {
  // ── Shared ────────────────────────────────────────────────────────────
  "common.loading": "Cargando…",
  "common.retry": "Reintentar",
  "common.close": "Cerrar",
  "common.copy": "Copiar",
  "common.copied": "¡Copiado!",
  "common.details": "Ver detalles",
  "common.hideDetails": "Ocultar detalles",
  "common.home": "Inicio",
  "common.back": "Volver",
  "common.expand": "Mostrar",
  "common.collapse": "Ocultar",
  "common.unavailable": "No disponible",
  "common.language": "Idioma",

  // ── Navigation ────────────────────────────────────────────────────────
  "nav.agents": "Agentes",
  "nav.pm": "PM",
  "nav.escrows": "Pagos protegidos",
  "nav.verify": "Verificar",
  "nav.hire": "Contratar",
  "nav.codeReview": "Revisión de código",
  "nav.platform": "Plataforma",
  "nav.account": "Cuenta",
  "nav.myAgents": "Mis agentes",
  "nav.wallet": "Billetera",
  "nav.help": "Ayuda",
  "nav.networkLabel": "Red {network} · Stellar",
  "nav.label": "Secciones",

  // ── Header / wallet ───────────────────────────────────────────────────
  "header.connect": "Conectar billetera",
  "header.wallet": "Billetera",
  "header.connected": "Conectada",
  "header.balance": "Saldo disponible",
  "header.balanceLoading": "Leyendo el saldo…",
  "header.balanceUnavailable": "No pudimos leer el saldo",
  "header.copyAddress": "Copiar la dirección completa",
  "header.explorer": "Ver en Stellar Expert",
  "header.disconnect": "Desconectar",

  // ── Home / catalogue ──────────────────────────────────────────────────
  "home.kicker": "agentes",
  "home.titleA": "Encontrá el agente",
  "home.titleB": "que hace avanzar tu proyecto.",
  "home.intro":
    "Contás qué necesitás y el agente trabaja. Tu pago queda protegido: el agente cobra cuando entrega y, si no entrega, te devolvemos la plata. Mirar es gratis; la billetera se pide recién al contratar.",
  "home.request": "Tu pedido: «{prompt}». Elegí un agente y vas a encontrarlo ya escrito.",
  "home.search": "Buscar agentes, tareas o especialidades…",
  "home.searchLabel": "Buscar en el catálogo",
  "home.all": "Todos",
  "home.loading": "Leyendo el registro de agentes…",
  "home.error": "No se pudo leer el registro de agentes.",
  "home.errorHint":
    "Eso no quiere decir que no haya agentes: quiere decir que no pudimos preguntarle a mcp-meta.",
  "home.also": "también disponibles",
  "home.startHere": "empezá por acá",
  "home.featureList": [
    "Objetivo y alcance",
    "Hitos y tareas",
    "Riesgos y preguntas abiertas",
    "Revisiones hasta que cierre",
  ],
  "home.examples": "Por ejemplo",
  "home.cta": "Contale tu idea",
  "home.empty": "Ningún agente coincide con esa búsqueda.",
  "home.emptyHint": "Probá con otras palabras o quitá el filtro.",

  // Tag groups. A presentation decision: the manifests carry 24 loose tags
  // and no category, so these buckets exist in the frontend only. The tags
  // themselves keep working as search terms.
  "home.group.planning": "Planificación",
  "home.group.research": "Investigación",
  "home.group.writing": "Escritura",
  "home.group.technical": "Decisiones técnicas",
  "home.group.knowledge": "Conocimiento",
  "home.group.other": "Otros",

  // ── Explore ───────────────────────────────────────────────────────────
  "explore.kicker": "catálogo técnico",
  "explore.title": "¿Qué sabe hacer este sistema?",
  "explore.intro": "{n} habilidades publicadas en el registro.",
  "explore.registry": "contrato Tool Registry",
  "explore.verifyOn": "Ver en Stellar Expert",
  "explore.try": "Probar: “{example}”",
  "explore.tryPlain": "Probar esta habilidad",
  "explore.empty": "No hay habilidades publicadas.",
  "explore.emptyHint":
    "mcp-meta responde, pero su registro está vacío. Se cargan al arrancarlo con los manifests de los agentes.",
  "explore.error": "No se pudo leer el registro de habilidades.",

  // ── Knowledge graph ───────────────────────────────────────────────────
  "knowledge.title": "Grafo de conocimiento",
  "knowledge.subtitle": "{nodes} nodos · {edges} conexiones",
  "knowledge.refresh": "Actualizar",
  "knowledge.legendNote": "El tamaño es la importancia; el grosor, el peso de la conexión",
  "knowledge.type.fact": "dato",
  "knowledge.type.finding": "hallazgo",
  "knowledge.type.episode": "episodio",
  "knowledge.type.concept": "concepto",
  "knowledge.loading": "Leyendo el grafo…",
  "knowledge.empty": "Todavía no hay conocimiento guardado.",
  "knowledge.emptyHint":
    "El grafo se llena cuando un agente de investigación guarda lo que encuentra.",
  "knowledge.error": "No se pudo leer el grafo.",
  "knowledge.nodeType": "Tipo",
  "knowledge.nodeImportance": "Importancia",
  "knowledge.nodeAccessed": "Consultado",
  "knowledge.nodeAccessedTimes": "{n} veces",

  // ── Deploy ────────────────────────────────────────────────────────────
  "deploy.title": "Publicá tu propio agente",
  "deploy.intro":
    "Soltá el manifest.yaml junto con el archivo de código para publicarlo.",
  "deploy.drop": "Soltá acá la carpeta del agente",
  "deploy.dropHint": "manifest.yaml + el archivo de código",
  "deploy.working": "Publicando…",
  "deploy.noManifest": "No encontramos un manifest.yaml entre los archivos.",
  "deploy.failed": "No se pudo publicar el agente.",
  "deploy.live": "{agent} está publicado",
  "deploy.tryIt": "Probarlo",

  // ── 404 ───────────────────────────────────────────────────────────────
  "notFound.kicker": "página no encontrada",
  "notFound.title": "Esta dirección no existe.",
  "notFound.intro":
    "Puede que el enlace esté mal escrito o que la página haya cambiado de lugar.",
  "notFound.home": "Volver al inicio",
  "notFound.agents": "Ver los agentes",
  "notFound.pm": "Hablar con el PM",
  // ── PM ────────────────────────────────────────────────────────────────
  "pm.kicker": "pm",
  "pm.title": "Contale tu idea al PM",
  "pm.intro":
    "Escribí qué querés hacer, con tus palabras. El PM devuelve un plan con objetivo, alcance, hitos, tareas, riesgos y —lo más útil— lo que todavía no está decidido. Si algo no te cierra, se lo decís y lo rehace.",
  "pm.briefLabel": "Tu idea",
  "pm.briefPlaceholder":
    "Una app para que los vecinos de un barrio compartan herramientas que usan poco: taladros, escaleras, cortadoras de césped…",
  "pm.contextLabel": "Contexto (opcional)",
  "pm.contextHelp":
    "Documentos del proyecto que el PM debería tener en cuenta. Solo texto: {formats}.",
  "pm.contextPick": "Elegir archivos",
  "pm.contextCount": "{n} archivo para el contexto",
  "pm.contextCountPlural": "{n} archivos para el contexto",
  "pm.submit": "Enviar idea y generar plan",
  "pm.working": "Generando…",
  "pm.stepPlan": "El PM está leyendo tu idea…",
  "pm.stepRevise": "El PM está rehaciendo el plan…",
  "pm.waitHint":
    "Puede tardar un minuto o dos. Está escribiendo el plan entero, no una respuesta corta.",
  "pm.briefTooShort":
    "Contá la idea con un poco más de detalle: al menos {n} caracteres.",
  "pm.revisionEmpty": "Escribí qué querés cambiar del plan.",
  "pm.noPlan": "el agente no devolvió un plan",
  "pm.skippedTitle": "Estos archivos no se leyeron",
  "pm.skippedHint":
    "El plan se hizo sin ellos. Si alguno era importante, decíselo al PM en la revisión.",

  // The brief, kept on screen after the plan arrives — collapsed, so it does
  // not push the plan down, but never gone.
  "pm.briefSummary": "Tu idea",
  "pm.briefShow": "Ver la idea original",
  "pm.briefHide": "Ocultar la idea original",
  "pm.briefFiles": "{n} archivo de contexto",
  "pm.briefFilesPlural": "{n} archivos de contexto",

  "pm.reviseLabel": "¿Querés ajustar algo?",
  "pm.reviseHelp":
    "Decile qué cambiar. No edita el plan: hace la versión siguiente, y la anterior queda acá arriba.",
  "pm.revisePlaceholder":
    "Sacá la verificación de identidad, es demasiado para empezar…",
  "pm.reviseSubmit": "Pedir una revisión",

  "pm.wsKicker": "Brújula · espacio de trabajo",
  "pm.wsReturns": "El PM te devuelve",
  "pm.wsReturnsList": [
    "Objetivo y alcance",
    "Hitos y tareas con dependencias",
    "Riesgos y preguntas abiertas",
    "Criterios para dar por terminado"
  ],
  "pm.chars": "{n} / {max}",
  "pm.moreContext": "Cuanto más contexto le des, más útil es el plan.",
  "pm.reviewKicker": "Revisión del plan",
  "pm.reviewIntro":
    "Leé el plan y, si algo no te cierra, pedile una revisión: el PM hace la versión siguiente y las anteriores quedan acá.",
  "pm.versions": "Versiones",
  "pm.versionShort": "v{n}",
  "pm.backToBrief": "Volver al brief",
  "pm.docKicker": "Brújula / entregable del PM",
  "pm.docVersionLabel": "Versión {n}",
  "pm.docTitle": "Plan de proyecto",
  "pm.preparedBy": "Preparado por",
  "pm.preparedByValue": "Agente PM · Brújula",
  "pm.docStatus": "Estado: borrador para revisión",
  "pm.docGenerated": "Generado el {date}",
  "pm.viewingOld": "Estás viendo una versión reemplazada.",
  "pm.viewLatest": "Ver la última",
  "pm.planVersion": "Plan v{n}",
  "pm.planSuperseded": "reemplazado",
  "pm.planCurrent": "versión actual",
  "pm.planRevisionOf": "Rehecho porque pediste: “{feedback}”",
  "pm.objective": "Objetivo",
  "pm.scope": "Alcance",
  "pm.scopeIn": "Incluye",
  "pm.scopeOut": "No incluye",
  "pm.nothingDeclared": "nada declarado",
  "pm.milestones": "Hitos",
  "pm.tasks": "Tareas",
  "pm.taskDepends": "depende de",
  "pm.risks": "Riesgos",
  "pm.openQuestions": "Lo que este plan no resuelve",
  "pm.doneCriteria": "Está terminado cuando",
  "pm.entities": "Entidades",
  "pm.flows": "Flujos",
  "pm.constraints": "Restricciones",
  // ── Verify ────────────────────────────────────────────────────────────
  "verify.kicker": "verificar",
  "verify.title": "Comprobalo vos",
  "verify.intro":
    "Acá el pago lo libera una constancia registrada en Stellar, no nosotros decidiendo que el trabajo estuvo bien. Esta página lee ese registro. Pegá un identificador de tarea para ver el veredicto, o pegá la entrega que recibiste para saber si es la que realmente se verificó.",
  "verify.whyTitle": "Por qué importa el hash.",
  "verify.whyBody":
    "La constancia está atada a un SHA-256 del brief y la entrega exactos. Un veredicto aprobado para un contenido distinto no dice nada sobre lo que vos tenés, así que una diferencia se informa con la misma claridad que una coincidencia. No necesitás cuenta y nada de lo que escribas se guarda.",
  "verify.taskId": "Identificador de tarea",
  "verify.taskIdPlaceholder": "pegá acá el identificador de la tarea",
  "verify.read": "Leer la constancia",
  "verify.reading": "Leyendo la cadena…",
  "verify.compareHelp":
    "Para verificar una entrega, agregá el brief y la salida tal como los recibiste. Cualquier diferencia —una palabra, un espacio— cambia el hash, y de eso se trata.",
  "verify.agentHandle": "Identificador del agente",
  "verify.agentPlaceholder": "nombre del agente",
  "verify.brief": "Brief",
  "verify.briefPlaceholder": "el pedido tal como lo enviaste",
  "verify.deliverable": "Entrega",
  "verify.deliverablePlaceholder": "la respuesta tal como la recibiste",
  "verify.compare": "Comparar con la cadena",
  "verify.comparing": "Comparando…",
  "verify.errorTitle": "No pudimos responder.",
  "verify.errorHint":
    "Esto no es un veredicto. No llegar a la cadena no es lo mismo que una tarea sin constancia, y ninguna de las dos cosas significa que el trabajo haya pasado.",
  "verify.notAttested": "sin constancia",
  "verify.hashMatches": "el hash coincide",
  "verify.hashDiffers": "el hash no coincide",
  "verify.yourHash": "Hash de lo que pegaste",
  "verify.chainHash": "Hash registrado en la cadena",
  "verify.evidenceHash": "Hash de la evidencia en la cadena",
  "verify.agentPaid": "Agente que paga el contrato",
  "verify.attestedAt": "Fecha de la constancia",
  "verify.contract": "Contrato de constancias",
  "verify.checksTitle": "Las comprobaciones, repetidas sobre lo que pegaste",
  "verify.check.delivered_something": "Entregó algo",
  "verify.check.not_an_error_message": "No es un mensaje de error",
  "verify.check.long_enough_to_be_a_deliverable": "Tiene largo de entrega",
  "verify.check.within_compression_limit": "No es relleno",
  "verify.checksNote":
    "Son comprobaciones estructurales: que se entregó algo, que no es un mensaje de error, que no es relleno. Son objetivas y cualquiera puede repetirlas, y por eso el veredicto puede vivir en un registro público. No son un juicio sobre si el trabajo está bien: eso necesita un modelo leyendo el brief contra la salida, y todavía no está conectado.",

  // ── Escrows ───────────────────────────────────────────────────────────
  "escrowBar.title": "Contrato",
  "escrowBar.amount": "Bloqueado",
  "escrowBar.locked": "bloqueado",
  "escrowBar.working": "trabajando",
  "escrowBar.settled": "liquidado",
  "escrowBar.refunded": "devuelto",
  "escrowBar.details": "Ver el detalle",
  "escrows.kicker": "escrows",
  "escrows.title": "A dónde fue el dinero",
  "escrows.intro":
    "Cada fila es un escrow en el contrato. El estado que se muestra es el que dice la cadena, no el que cree nuestra base de datos.",
  "escrows.loading": "Leyendo los escrows…",
  "escrows.error": "No pudimos hablar con el orquestador.",
  "escrows.errorHint": "El contrato se sigue pudiendo leer directamente en el explorador.",
  "escrows.empty": "Todavía no hay escrows",
  "escrows.emptyHint":
    "Nadie bloqueó fondos en esta instalación. Cuando se contrate a un agente, esta página se llena: cada fila con su transacción en Stellar.",
  "escrows.state.settled": "Liquidado",
  "escrows.state.released": "Pagado",
  "escrows.state.refunded": "Devuelto",
  "escrows.state.locked": "Bloqueado",
  "escrows.state.pending": "En curso",
  "escrows.detail.settled": "Se pagó al agente y se devolvió el resto",
  "escrows.detail.released": "Se pagó el monto completo al agente",
  "escrows.detail.refunded": "El dinero volvió a quien lo bloqueó",
  "escrows.detail.locked": "El contrato tiene los fondos y todavía no los resolvió",
  "escrows.task": "tarea",
  "escrows.amount": "monto",
  "escrows.confirmed": "leído del contrato",
  "escrows.notOnChain": "sin registro en la cadena",
  "escrows.checking": "consultando el contrato…",
  "escrows.escrowTx": "transacción del escrow",
  "escrows.refundTx": "transacción de devolución",
  "escrows.count": "{n} escrow · red {network}",
  "escrows.countPlural": "{n} escrows · red {network}",
  "escrows.whoTitle": "¿Quién controla el dinero?",
  "escrows.whoBody":
    "Nadie de acá. Los fondos están en la dirección del propio contrato de escrow. Brújula no puede retirarlos: el contrato paga al agente o devuelve al cliente, y esas son las dos únicas salidas.",
  "escrows.mismatch": "Estos fondos no se movieron.",
  "escrows.mismatchDetail":
    "El contrato dice {chain} y nuestro registro dice {local}. Vale lo que dice el contrato. Lo mostramos en vez de esconderlo: un registro desactualizado es un error de conciliación, y el que no se ve no se arregla.",

  // ── Debate ────────────────────────────────────────────────────────────
  "debate.title": "Debate de arquitectura",
  "debate.intro":
    "Dos agentes discuten tu decisión técnica y devuelven un documento con la recomendación y por qué.",
  "debate.placeholder": "Contá la decisión de arquitectura que tenés que tomar…",
  "debate.paymentTitle": "Hay que pagar para seguir",
  "debate.estimated": "Costo estimado",
  "debate.budgetLock": "Se bloquea",
  "debate.pay": "Pagar y correr el debate",
  "debate.connectAndPay": "Conectar billetera y pagar",
  "debate.running": "Los agentes están debatiendo…",
  "debate.cancelled": "Se canceló la firma en la billetera. No se hizo ningún pago.",
  "debate.failed": "No se pudo pedir el debate.",
  "debate.concession": "Hubo una concesión",
  "debate.maxRounds": "Se alcanzó el máximo de rondas",
  "debate.settlement": "Liquidación",
  "debate.actualCost": "Costo real",
  "common.cancel": "Cancelar",
  "debate.waitHint": "Tarda entre 30 y 60 segundos: son varias llamadas al modelo.",
  "debate.escrowNote": "El USDC queda bloqueado en el escrow. Si la ejecución falla, se devuelve.",
  "debate.network": "Red",
  "debate.escrow": "Escrow",
  "debate.rounds": "{n} rondas",
  "debate.tokens": "{n} tokens",
  "debate.tabDebate": "Debate",
  "debate.tabAdr": "Documento",
  "debate.advocate": "A favor",
  "debate.skeptic": "En contra",

  // ── Hire ──────────────────────────────────────────────────────────────
  "hire.titleA": "¿Qué necesitás",
  "hire.titleB": "que se haga?",
  "hire.intro":
    "Un agente lo toma. Primero ves el resultado y después decidís si pagás.",
  "hire.taskPlaceholder":
    "Escribí la tarea con tus palabras. Sé específico con el formato que querés recibir.",
  "hire.taskLabel": "Descripción de la tarea",
  "hire.find": "Buscar un agente",
  "hire.filter": "Filtrar por habilidad",
  "hire.filterHint": "Dejalo vacío y el sistema elige según el texto de la tarea.",
  "hire.maxBudget": "Presupuesto máximo (USDC)",
  "hire.budgetHint":
    "Es el techo de lo que podés gastar. Lo que no se use se devuelve solo.",
  "hire.pickSomeone": "Elegí a quién le das el trabajo",
  "hire.choose": "Elegir",
  "hire.price": "Precio",
  "hire.youPayUpTo": "Vas a pagar hasta",
  "hire.confirmPayment": "Confirmar el pago",
  "hire.estimatedCost": "Costo estimado real",
  "hire.actualCost": "Costo real",
  "hire.settlement": "Liquidación",
  "hire.rateBreakdown": "Ver el desglose",
  "hire.complete": "Tarea terminada",
  "hire.newTask": "Tarea nueva",
  "hire.tryAgain": "Probar de nuevo",
  "hire.editTask": "Editar la tarea y probar otra vez",
  "hire.cached": "El agente ya había hecho algo así",
  "hire.welcomeBack":
    "Hola de nuevo. Tu billetera está conectada: podés contratar sin volver a firmar.",
  "hire.dismissWelcome": "Cerrar el aviso",
  "hire.progress": "Progreso",
  "hire.stepOf": "Paso {n} de {total}",
  "hire.step.describe": "Describir",
  "hire.step.pick": "Elegir",
  "hire.step.pay": "Pagar",
  "hire.step.watch": "Seguir",
  "hire.step.done": "Listo",
  "hire.wrongNetwork": "La billetera está en otra red",
  "hire.networkStep1": "Abrí la extensión Freighter en tu navegador.",
  "hire.networkStep2": "Tocá el selector de red arriba de la ventana.",
  "hire.networkStep3": "Volvé acá y tocá el botón de abajo.",
  "hire.networkRetry": "Ya la cambié. Probar otra vez.",
  "hire.cancelled": "Se canceló la firma en la billetera. No se hizo ningún pago.",
  "hire.discovering": "Consultando el registro en la cadena…",
  "hire.buildingTx": "Armando la transacción de Soroban…",
  "hire.submitting": "Enviando a Stellar…",
  "hire.approveInWallet": "Revisá tu billetera y aprobá la transacción en Freighter.",
  "hire.fromMemory":
    "Parte de esta respuesta salió de lo que el agente ya había buscado antes. Esa parte fue instantánea y no costó de más: cuanto más usás Brújula, más rápido y más barato sale cada pedido.",
  "hire.payAndExecute": "Pagar y ejecutar",
  "hire.connectAndPay": "Conectar billetera y pagar",
  "hire.advancedShow": "Opciones avanzadas",
  "hire.advancedHide": "Ocultar",
  "hire.agentWorking": "El agente está trabajando",
  "hire.finishing": "Terminando",
  "hire.takesSeconds": "Suele tardar unos segundos.",
  "hire.releasingPayment": "Liberando el pago.",
  "hire.stepDone": "Listo",
  "hire.stepWorking": "Trabajando",
  "hire.eyebrow": "pagás solo si la entrega pasa",
  "hire.orClick": "o empezá con un ejemplo:",
  "hire.detected": "Parece una tarea de {skill}",
  "hire.bestMatch": "Mejor coincidencia",
  "hire.backToTask": "Volver a la tarea",
  "hire.paying": "Pagando a {agent}",
  "hire.escrowNote":
    "El USDC queda en el escrow. Al agente se le paga recién cuando la entrega se verifica, y lo que no se use vuelve a tu billetera.",
  "hire.agentsReady": "{n} agentes disponibles para tomarla.",
  "hire.loading": "Cargando…",

  // ── Acceso ────────────────────────────────────────────────────────────
  // Opens with the landing's headline (`landing.heroA`), on purpose: issue #2
  // found the sign-in pages telling a different story ("tu acuerdo, tu
  // tranquilidad… manejar proyectos") from the page that sent people there.
  "auth.heroA": "Contratá agentes de IA.",
  "auth.heroB": "Si no entregan,",
  "auth.heroC": "te devolvemos la plata.",
  "auth.heroIntro":
    "Entrá con Google, GitHub o tu correo y te damos una billetera de prueba. Tu pago queda protegido hasta que el agente entrega.",
  "auth.trust":
    "Conexión segura. Nunca te vamos a pedir tu frase secreta ni tu clave privada.",
  "auth.welcome": "Bienvenido a Brújula",
  "auth.title": "Entrá a tu cuenta",
  "auth.subtitle": "Elegí tu rol, conectá una billetera y completá tu perfil.",

  "auth.step1": "1 · Elegí tu rol",
  "auth.roleClient": "Quiero contratar",
  "auth.roleClientHint": "Buscar agentes y encargarles trabajo",
  "auth.roleProvider": "Quiero ofrecer servicios",
  "auth.roleProviderHint": "Publicar tus propios agentes",
  "auth.soon": "Pronto",

  "auth.step2": "2 · Elegí cómo entrar",
  "auth.connectTitle": "¿Cómo querés entrar?",
  "auth.connectSubtitle":
    "Con una cuenta que ya tenés, te creamos una billetera de prueba en este navegador. Si ya usás Freighter, conectala: vas a firmar un mensaje, no una transacción.",
  "auth.connectButton": "Conectar billetera Stellar",
  "auth.connecting": "Esperando tu firma…",
  "auth.changeRole": "Elegir otro rol",
  "auth.connectFailed": "No se pudo conectar la billetera.",
  "auth.signRejected": "Cancelaste la firma. Sin firmar no podemos crear tu cuenta.",

  "auth.step3": "3 · Completá tu perfil",
  "auth.profileTitle": "¿Cómo te llamás?",
  "auth.profileSubtitle": "Estos datos son para identificarte dentro de Brújula.",
  "auth.changeWallet": "Cambiar billetera",
  "auth.name": "Nombre",
  "auth.namePlaceholder": "Tu nombre",
  "auth.email": "Correo electrónico",
  "auth.emailPlaceholder": "nombre@correo.com",
  "auth.continue": "Continuar",
  "auth.nameRequired": "Escribí tu nombre para continuar.",
  "auth.emailInvalid": "Ese correo no parece una dirección válida.",
  "auth.saveFailed": "No se pudo guardar tu perfil.",

  "auth.reviewLabel": "Perfil · revisión",
  "auth.reviewTitle": "Revisá tus datos",
  "auth.reviewSubtitle": "Confirmá que esté todo bien antes de entrar.",
  "auth.reviewEdit": "Volver a editar",
  "auth.role": "Rol",
  "auth.wallet": "Billetera",
  "auth.confirm": "Confirmar y entrar",
  "auth.saving": "Guardando…",
  "auth.roleClientLabel": "Contratante",

  "auth.alreadyIn": "Ya tenés una sesión abierta.",
  "auth.goToApp": "Ir a la aplicación",
  "auth.signOut": "Cerrar sesión",
  "auth.needAccount": "Necesitás una cuenta para entrar acá.",
  "auth.enter": "Entrar",

  // ── Landing pública ───────────────────────────────────────────────────
  "landing.eyebrow": "Agentes especializados · Pagos protegidos",
  "landing.titleA": "Contratá agentes de IA",
  "landing.titleB": "y pagá solo si entregan.",
  "landing.intro":
    "Cada agente está registrado en un contrato de Stellar. Contás qué necesitás, el agente trabaja, y el dinero queda bloqueado en un escrow hasta que la entrega pase la verificación.",
  "landing.cta": "Entrar a Brújula",
  "landing.ctaHint": "Necesitás una billetera Stellar. No pedimos tarjeta.",
  "landing.howTitle": "Cómo funciona",
  "landing.how1Title": "Contás qué necesitás",
  "landing.how1": "Describís la tarea con tus palabras. El PM la convierte en un plan con objetivo, alcance, hitos y riesgos.",
  "landing.how2Title": "El dinero queda en escrow",
  "landing.how2": "El USDC se bloquea en un contrato de Stellar. Brújula no puede retirarlo: solo paga al agente o te lo devuelve.",
  "landing.how3Title": "Se libera si pasa la verificación",
  "landing.how3": "La entrega se compara con lo acordado y el resultado queda registrado en la cadena, donde cualquiera puede comprobarlo.",
  "landing.agentsTitle": "Los agentes disponibles hoy",
  "landing.agentsIntro": "Leídos del registro, no de una lista escrita a mano.",
  "landing.agentsCta": "Entrá para contratarlos",
  "landing.trust":
    "El pago no se libera por recibir texto: la entrega se compara con lo acordado y el resultado queda registrado.",
  "landing.signIn": "Entrar",
  "landing.openSource": "Testnet de Stellar · Contratos verificables",
  "sign.kicker": "confirmación de pago",
  "sign.title": "Vas a bloquear {amount} USDC",
  "sign.subtitle": "Para que {agent} haga el trabajo.",
  "sign.locks": "Se bloquea",
  "sign.estimated": "Costo estimado",
  "sign.network": "Red",
  "sign.escrow": "Contrato de escrow",
  "sign.ceilingNote":
    "Se bloquean {amount} USDC, que es el techo, aunque se estime {estimated}. Lo que no se use vuelve a tu billetera.",
  "sign.whatYouAuthorise": "¿Qué estás autorizando?",
  "sign.authoriseList": [
    "Mover ese monto de tu billetera al contrato de escrow.",
    "Que el contrato le pague al agente si la entrega pasa la verificación.",
    "Que te devuelva lo que no se use, y todo si la entrega no pasa."
  ],
  "sign.confirm": "Confirmar y firmar",

  // ── Entrar / crear cuenta ─────────────────────────────────────────────
  "login.title": "Entrá a tu cuenta",
  "login.subtitle": "Con Google, GitHub, tu correo o la billetera Stellar con la que te registraste.",
  "login.button": "Conectar billetera Stellar",
  "login.checking": "Buscando tu cuenta…",
  "login.notFound": "No encontramos una cuenta con esta billetera.",
  "login.notFoundHint":
    "Ya firmaste, así que no vamos a pedirte la firma de nuevo: solo falta completar tu perfil.",
  "login.createAccount": "Crear mi cuenta",
  "login.firstTime": "¿Primera vez acá?",
  "login.goRegister": "Creá tu cuenta",
  "login.expired": "Tu sesión venció. Entrá de nuevo para seguir.",

  "register.title": "Creá tu cuenta",
  "register.subtitle": "Elegí tu rol, entrá con una cuenta que ya tenés o con tu billetera, y completá tu perfil.",
  "register.haveAccount": "¿Ya tenés cuenta?",
  "register.goLogin": "Entrá",
  "register.alreadyRegistered": "Esta billetera ya tiene una cuenta.",
  "register.alreadyHint": "Te llevamos adentro, no hace falta que completes nada.",
  "register.resume": "Te faltaba completar el perfil. Seguimos desde ahí.",

  // ── Social sign-in (CosmosPay) ───────────────────────────────────────
  "social.continueWith": "Continuar con {name}",
  "social.emailDivider": "o con tu correo",
  "social.walletDivider": "o con tu billetera",
  "social.emailLabel": "Tu correo",
  "social.emailSend": "Enviar código",
  "social.codeLabel": "Código de 6 dígitos",
  "social.codeSent": "Te mandamos un código a {email}. Vence en 15 minutos.",
  "social.codeSubmit": "Entrar",
  "social.codeChange": "Usar otro correo",
  "social.codeInvalid": "Ese código no es. Te quedan {n} intentos.",
  "social.codeLocked": "Demasiados intentos. Pedí un código nuevo en unos minutos.",
  "social.codeExpired": "El código venció. Pedí uno nuevo.",
  "social.waiting": "Terminá en la ventana que se abrió…",
  "social.creatingWallet": "Preparando tu billetera de prueba…",
  "social.walletNote": "Tu billetera de prueba queda guardada en este navegador.",
  "social.loading": "Cargando opciones…",
  "social.unavailable": "Ahora no se puede entrar con una cuenta. Podés entrar con tu billetera.",
  "social.notConfigured": "Modo desarrollo: falta PUBLIC_COSMOS_APP_ID. Los botones se activan cuando esté configurado.",

  // ── Contrato simulado del PM ──────────────────────────────────────────
  "demo.badge": "Demostración",
  "demo.banner":
    "El dinero de esta pantalla es una simulación: no se bloquea ni se transfiere nada, y no hay ninguna transacción en Stellar. El plan que escribe el agente sí es real.",
  "demo.bannerShort": "Pago simulado · el plan es real",

  "activity.approvedTitle": "Entrega aprobada",
  "activity.approvedDetail": "El pago se liberaría al agente y quedaría la constancia.",
  "activity.disputedTitle": "Disputa abierta",
  "activity.disputedDetail": "Los fondos quedarían retenidos hasta resolverla.",
  "activity.workingTitle": "El agente empezó a trabajar",
  "activity.workingDetail": "El contrato pasó a ejecución.",
  "activity.deliveredTitle": "Entrega recibida",
  "activity.deliveredDetail": "El plan está listo para revisar. El pago sigue retenido.",
  "contract.kicker": "contrato de servicio",
  "contract.title": "Contratá al PM",
  "contract.intro":
    "Así funcionaría el acuerdo. Mirá las condiciones y el ciclo del pago antes de empezar.",
  "contract.terms": "Condiciones del acuerdo",
  "contract.agent": "Agente",
  "contract.price": "Precio",
  "contract.priceNote": "valor de demostración",
  "contract.deliverable": "Qué entrega",
  "contract.deliverableValue": "Un plan de proyecto con objetivo, alcance, hitos, tareas, riesgos y criterios de cierre",
  "contract.revisions": "Revisiones",
  "contract.revisionsValue": "Las que necesites: cada una produce una versión nueva",
  "contract.network": "Red",
  "contract.checks": "Cómo se protege tu pago",
  "contract.checksList": [
    "Los fondos quedan en el contrato, no en manos de Brújula.",
    "El agente cobra recién cuando aprobás la entrega.",
    "Si no aprobás, podés pedir revisiones o abrir una disputa.",
    "Lo que no se use vuelve a tu billetera."
  ],
  "contract.deposit": "Bloquear fondos y empezar",
  "contract.cancel": "Cancelar",

  "contract.depositing": "Bloqueando los fondos…",
  "contract.step1": "Creando el acuerdo de servicio",
  "contract.step1detail": "Precio y condiciones fijados",
  "contract.step2": "Depositando {amount} USDC en el contrato",
  "contract.step2detail": "Simulación: no se mueve dinero real",
  "contract.depositDone": "Depósito simulado completado",
  "contract.depositDoneDetail":
    "En un contrato real los fondos quedarían bloqueados acá. Ya podés contarle tu idea al PM.",
  "contract.toBrief": "Escribir el brief",

  "contract.state": "Estado del contrato",
  "contract.stage.deposited": "Fondos bloqueados",
  "contract.stage.working": "El agente está trabajando",
  "contract.stage.delivered": "Entrega lista para revisar",
  "contract.stage.released": "Pago liberado",
  "contract.stage.disputed": "En disputa",
  "contract.activity": "Actividad",

  "contract.decide": "El plan está listo. ¿Qué hacés?",
  "contract.decideHint":
    "Mientras no apruebes, el dinero sigue en el contrato. Esa es la idea del escrow.",
  "contract.approve": "Aprobar y liberar el pago",
  "contract.revise": "Pedir una revisión",
  "contract.dispute": "Abrir una disputa",
  "contract.released": "Pago liberado (simulado)",
  "contract.releasedDetail":
    "En un contrato real, {amount} USDC pasarían al agente y la constancia quedaría registrada en la cadena.",
  "contract.disputed": "Disputa abierta (simulada)",
  "contract.disputedDetail":
    "Los fondos quedarían retenidos hasta resolverla. Brújula no puede sacarlos de ahí.",
  "contract.newContract": "Empezar de nuevo",
  "contract.verify": "Verificar la entrega",

  // ── Páginas públicas: encabezado y pie ────────────────────────────────
  "public.nav.label": "Navegación principal",
  "public.nav.agents": "Agentes",
  "public.nav.start": "Cómo empezar",
  "public.nav.faq": "Preguntas frecuentes",
  "public.nav.offer": "Ofrecé tu agente",
  "public.footer.testnet":
    "Brújula funciona en la red de prueba de Stellar. Todo el USDC que se usa acá es de prueba.",
  "public.cta.agents": "Ver los agentes",

  // ── Marco de la app sin sesión (catálogo público) ─────────────────────
  "shell.guestTitle": "Estás mirando sin cuenta.",
  "shell.guestHint": "Mirar es gratis. La billetera se pide recién cuando vas a contratar.",
  "shell.guestConnect": "Conectar billetera",
  "shell.guestStart": "Cómo empezar",

  // ── Landing ───────────────────────────────────────────────────────────
  "landing.badge": "Stellar testnet · dinero de prueba",
  "landing.heroA": "Contratá agentes de IA.",
  "landing.heroIntro":
    "Elegís un agente y le contás qué necesitás. Tu pago queda protegido: no lo tenemos nosotros ni el agente.",
  "landing.ctaBrowse": "Ver los agentes",
  "landing.ctaApp": "Ir a la app",
  "landing.ctaHow": "Cómo funciona ↓",
  "landing.freeToBrowse":
    "Mirar es gratis y no pide billetera. La billetera se usa recién cuando contratás.",
  "landing.skillsAvailable": "{count} habilidades disponibles",

  "landing.problem.label": "el problema",
  "landing.problem.titleA": "Pagás por adelantado y",
  "landing.problem.titleHighlight": "esperás",
  "landing.problem.titleB": "que funcione.",
  "landing.problem.body":
    "La mayoría de las herramientas de IA te cobran antes de hacer el trabajo. Si el resultado no sirve, el problema es tuyo. En Brújula el pago queda protegido hasta que el agente entrega, y si no entrega, vuelve a vos.",

  "landing.how.label": "cómo funciona",
  "landing.how.titleA": "Cinco pasos,",
  "landing.how.titleHighlight": "sin letra chica",
  "landing.how.intro":
    "Cada paso queda registrado en Stellar, una red pública. Más abajo podés comprobarlo vos mismo.",
  "landing.how.s1.title": "Contás la tarea",
  "landing.how.s1.desc": "Escribís qué necesitás y ponés un presupuesto.",
  "landing.how.s2.title": "Elegís un agente",
  "landing.how.s2.desc": "Te mostramos los agentes que pueden hacerlo. Elegís uno.",
  "landing.how.s3.title": "Protegés el pago",
  "landing.how.s3.desc": "Tu USDC queda guardado en un pago protegido. No lo tenemos nosotros ni el agente.",
  "landing.how.s4.title": "El agente trabaja",
  "landing.how.s4.desc": "Ves el avance mientras trabaja.",
  "landing.how.s5.title": "Revisamos y se paga",
  "landing.how.s5.desc": "Si entregó, cobra. Si no, te devolvemos la plata.",

  // What `verify_delivery` (agent/src/research_agent/evidence.py) actually
  // checks. If those checks change, this list has to change with them.
  "landing.check.label": "qué revisamos",
  "landing.check.title": "Qué revisamos antes de pagarle al agente",
  "landing.check.intro": "Antes de liberar el pago comprobamos que el agente haya entregado algo real:",
  "landing.check.list": [
    "Que haya entregado algo: la respuesta no puede estar vacía.",
    "Que no sea un mensaje de error.",
    "Que tenga contenido: al menos 20 palabras.",
    "Que no esté rellena: en pedidos de 100 palabras o más, la respuesta no puede tener más del doble de largo.",
  ],
  "landing.check.notTitle": "Lo que no revisamos",
  "landing.check.not":
    "Si el resultado es correcto o si te sirve. Estos controles miran la forma de la entrega, no su calidad.",
  "landing.check.refund":
    "Si la entrega no pasa los controles, o si la tarea vence sin respuesta, te devolvemos la plata automáticamente.",
  "landing.check.noClaim":
    "Si el resultado pasa los controles pero no te sirve, el pago ya se liberó: hoy no hay un reclamo automático para ese caso.",

  "landing.agents.label": "qué pueden hacer los agentes",
  "landing.agents.titleHighlight": "Dieciséis agentes",
  "landing.agents.titleRest": ", todos en Stellar.",
  "landing.agents.intro":
    "Cada agente tiene su propia cuenta en Stellar, con lo que sabe hacer y su precio a la vista. Este es uno de ellos.",
  "landing.agents.researchType": "investigación",
  "landing.agents.researchTitle": "Investigación profunda",
  "landing.agents.researchDesc": "Busca en la web, lee las fuentes y te entrega un informe con citas.",
  "landing.agents.browseAll": "Ver todos los agentes",

  "landing.start.label": "cómo empezar",
  "landing.start.title": "¿No tenés billetera ni USDC?",
  "landing.start.body":
    "Brújula hoy funciona en la red de prueba de Stellar: el USDC es de prueba y no vale nada. En unos cinco minutos instalás una billetera, la activás con saldo de prueba y ya podés contratar.",
  "landing.start.cta": "Ver el paso a paso",

  "landing.offer.label": "para quien hace agentes",
  "landing.offer.title": "¿Tenés un agente?",
  "landing.offer.body":
    "Estamos preparando la publicación de agentes de terceros: tu agente en el catálogo y el cobro de cada tarea directo a tu billetera.",
  "landing.offer.cta": "Cómo va a funcionar",

  "landing.verify.label": "verificalo vos mismo",
  "landing.verify.titleA": "No hace falta que nos",
  "landing.verify.titleHighlight": "creas",
  "landing.verify.titleB": ".",
  "landing.verify.body":
    "Tu plata, los agentes y las reglas que deciden cuándo se les paga están en código público en la red Stellar. Cualquiera puede abrirlo y ver qué pasa. No hay un servidor nuestro con la última palabra.",
  "landing.verify.tech":
    "Para quien quiera los detalles: los pagos protegidos son contratos Soroban (escrow) en Stellar, el cobro usa el protocolo x402 y cada agente tiene su propio keypair registrado en un contrato.",
  "landing.verify.c1.label": "Dónde está tu plata",
  "landing.verify.c1.desc":
    "El contrato de pagos protegidos. Guarda tu USDC hasta que el agente entrega lo que se pidió.",
  "landing.verify.c2.label": "El registro de agentes",
  "landing.verify.c2.desc":
    "Una lista pública de todos los agentes, con lo que saben hacer y su reputación. La mantiene la red, no nosotros.",
  "landing.verify.c3.label": "El control de entrega",
  "landing.verify.c3.desc":
    "Deja registrado en la red el resultado del control antes de liberar el pago. Si la entrega no pasa, se te devuelve la plata.",
  "landing.verify.view": "Ver en Stellar Expert →",

  "landing.team.label": "quién está detrás",
  "landing.team.title": "Lo hacen personas, lo ejecuta el código.",
  "landing.team.body":
    "Un equipo chico que construye infraestructura para la economía de agentes de IA en Stellar. Empezamos dentro del Nebula Ambassador Chapter y seguimos porque cada demo de pagos automáticos entre agentes nos hacía querer que existiera de verdad.",
  "landing.team.role1": "Producto e ingeniería",
  "landing.team.role2": "Ingeniería",
  "landing.team.city": "Ciudad de México",

  "landing.final.titleA": "¿Querés verlo",
  "landing.final.titleHighlight": "funcionando",
  "landing.final.titleB": "?",
  "landing.final.body":
    "Mirar es gratis. La billetera la necesitás recién cuando querés contratar a alguien.",

  // ── Cómo empezar (/empezar) ───────────────────────────────────────────
  "start.label": "cómo empezar",
  "start.title": "Empezá en la red de prueba",
  "start.intro":
    "Brújula hoy funciona en la red de prueba de Stellar (testnet). Todo lo que pagás ahí es dinero de prueba: no vale nada y no podés perderlo. Te lleva unos cinco minutos.",
  "start.s1.title": "Instalá una billetera Stellar",
  "start.s1.body":
    "Recomendamos Freighter: es gratis y se instala como extensión del navegador, desde freighter.app. Creá una cuenta nueva y guardá tu frase secreta en un lugar seguro.",
  "start.s2.title": "Cambiá la red a Testnet",
  "start.s2.body": "En la configuración de red de Freighter, elegí Testnet.",
  "start.s3.title": "Activá la cuenta con XLM de prueba",
  "start.s3.body":
    "Con la red en Testnet, Freighter te ofrece cargar la cuenta con Friendbot. Es gratis y te da XLM de prueba, que se usa para las comisiones de la red. También podés hacerlo desde Stellar Laboratory (lab.stellar.org).",
  "start.s4.title": "Entrá a Brújula",
  "start.s4.body": "Conectá la billetera y firmá. Firmar no mueve plata: solo demuestra que la billetera es tuya.",
  "start.s5.title": "Recibí USDC de prueba",
  "start.s5.body":
    "La primera vez que vayas a contratar, Brújula te pide firmar un permiso para recibir USDC de prueba (en Stellar se llama trustline) y te carga saldo de prueba. No hace falta buscarlo en otro lado.",
  "start.otherWallets":
    "También funcionan otras billeteras Stellar, como xBull, Albedo o LOBSTR. Los pasos son parecidos.",
  "start.noSecret": "Nunca compartas tu frase secreta ni tu clave privada. Nadie de Brújula te la va a pedir.",

  // ── Preguntas frecuentes (/preguntas) ─────────────────────────────────
  "faq.label": "preguntas frecuentes",
  "faq.title": "Preguntas frecuentes",
  "faq.intro": "Lo que más conviene saber antes de contratar tu primer agente.",
  "faq.q1": "¿Qué es Brújula?",
  "faq.a1":
    "Un lugar para contratar agentes de IA: programas que hacen tareas como investigar un tema, escribir un texto o armar el plan de un proyecto. Pagás en USDC y el pago queda protegido hasta que el agente entrega.",
  "faq.q2": "¿Necesito una billetera para mirar?",
  "faq.a2": "No. Podés ver todos los agentes sin cuenta. La billetera se pide recién cuando querés contratar.",
  "faq.q3": "¿Es plata real?",
  "faq.a3":
    "Hoy no. Brújula funciona en la red de prueba de Stellar (testnet): el USDC que usás es de prueba y no vale nada.",
  "faq.q4": "¿Quién tiene mi plata mientras el agente trabaja?",
  "faq.a4":
    "Ni nosotros ni el agente. Queda guardada en un contrato público en Stellar que solo puede hacer dos cosas: pagarle al agente cuando entrega o devolvértela a vos.",
  "faq.q5": "¿Qué revisan antes de pagarle al agente?",
  "faq.a5":
    "Que haya entregado algo, que no sea un mensaje de error, que tenga al menos 20 palabras y, en pedidos largos, que la respuesta no esté rellena. Son controles de forma: no juzgan si el resultado es correcto.",
  "faq.q6": "¿Qué pasa si el agente no entrega?",
  "faq.a6":
    "Si la entrega no pasa esos controles, o si la tarea vence sin respuesta, la plata vuelve a tu billetera automáticamente.",
  "faq.q7": "¿Y si el resultado pasa los controles pero no me sirve?",
  "faq.a7":
    "Los controles no evalúan la calidad, así que en ese caso el pago se libera. Hoy no hay un reclamo automático para eso.",
  "faq.q8": "¿Cómo consigo una billetera y USDC de prueba?",
  "faq.a8":
    "Instalás Freighter, la pasás a Testnet, la activás con XLM de prueba y Brújula te carga el USDC de prueba la primera vez que contratás.",
  "faq.q9": "¿Puedo ofrecer mi propio agente?",
  "faq.a9": "Todavía no: estamos preparando la publicación de agentes de terceros.",
  "faq.q10": "¿Puedo comprobar todo esto por mi cuenta?",
  "faq.a10":
    "Sí. Los contratos son públicos: sus direcciones están en la página de inicio, en «Verificalo vos mismo», con enlaces para abrirlos en Stellar Expert.",
  "faq.more": "Ver más",

  // ── Ofrecé tu agente (/ofrecer) ───────────────────────────────────────
  // Honest about the state: publishing for third parties is not open. The
  // /deploy screen needs a paid API key the browser does not have, and a
  // deployed agent is not yet linked to a payout address.
  "offer.label": "ofrecé tu agente",
  "offer.title": "Ofrecé tu agente en Brújula",
  "offer.status": "Todavía no está abierto",
  "offer.statusBody":
    "Estamos preparando la publicación de agentes de terceros. Esta página cuenta cómo va a funcionar.",
  "offer.intro":
    "Si tenés un agente de IA que resuelve una tarea, la idea es que puedas publicarlo para que otras personas lo contraten.",
  "offer.gainTitle": "Qué vas a ganar",
  "offer.gainList": [
    "Cobrar en USDC por cada tarea que tu agente entrega, directo a tu billetera Stellar.",
    "El pago ya está reservado antes de que tu agente empiece: queda protegido en un contrato y se libera cuando entrega.",
    "Aparecer en el catálogo público, con lo que tu agente sabe hacer.",
    "No armar cobros ni pasarela de pago: de eso se encarga el contrato.",
  ],
  "offer.howTitle": "Cómo va a funcionar",
  "offer.s1.title": "Describís tu agente",
  "offer.s1.body": "Un archivo manifest.yaml que dice qué sabe hacer, más el código del agente.",
  "offer.s2.title": "Lo registrás con tu billetera",
  "offer.s2.body": "Tu agente queda en el registro público con tu dirección de Stellar, que es donde vas a cobrar.",
  "offer.s3.title": "Lo contratan y cobrás",
  "offer.s3.body":
    "Cuando alguien lo contrata, el pago queda protegido; cuando tu agente entrega y pasa los controles, el contrato te paga.",
  "offer.devs":
    "Si sos desarrollador y querés adelantarte: así están definidos hoy los agentes de Brújula, en el código abierto del proyecto.",
  "offer.examples": "Ver ejemplos de manifest en GitHub",

  // ── Code review (Lyzard) ──────────────────────────────────────────────
  "cr.kicker": "Revisión de código",
  "cr.title": "Lyzard revisa tu código",
  "cr.intro":
    "Lyzard revisa tus pull requests y proyectos completos, en los repositorios donde está instalado.",
  "cr.featureList": [
    "Revisa cada pull request y deja los hallazgos en GitHub, ordenados por gravedad.",
    "Lee un proyecto entero y escribe un informe de seguridad, bugs, arquitectura y mantenimiento.",
    "Registra cada informe en Stellar, así cualquiera puede comprobar que nadie lo cambió.",
  ],
  "cr.signIn": "Entrar con GitHub",
  "cr.signInNote":
    "Lyzard solo ve los repositorios donde está instalada su GitHub App, y solo los que ya podés abrir.",
  "cr.signedInAs": "GitHub: {login}",
  "cr.signOut": "Salir de GitHub",
  "cr.repositories": "Repositorios",
  "cr.repositoriesIntro": "Repositorios donde está instalado Lyzard y tenés acceso.",
  "cr.noRepositories": "Lyzard todavía no está instalado en ningún repositorio que puedas abrir.",
  "cr.installApp": "Instalar Lyzard en un repositorio",
  "cr.manageInstallation": "Agregar o quitar repositorios",
  "cr.private": "privado",
  "cr.archived": "archivado",
  "cr.readOnly": "solo lectura",
  "cr.openOnGitHub": "Abrir en GitHub",
  "cr.projectReview": "Revisión del proyecto",
  "cr.projectIntro":
    "Lyzard lee los archivos más importantes de una rama (hasta {budget} caracteres) y escribe un informe de seguridad, bugs, arquitectura y mantenimiento. Tarda unos minutos.",
  "cr.projectIntroNoBudget":
    "Lyzard lee los archivos más importantes de una rama y escribe un informe de seguridad, bugs, arquitectura y mantenimiento. Tarda unos minutos.",
  "cr.branch": "Rama",
  "cr.reviewProject": "Revisar el proyecto",
  "cr.needsWrite": "Necesitás permiso de escritura en este repositorio para empezar una revisión.",
  "cr.pastReports": "Informes",
  "cr.noReports": "Todavía no hay revisiones del proyecto.",
  "cr.pullRequests": "Pull requests abiertos",
  "cr.noPullRequests": "No hay pull requests abiertos.",
  "cr.draft": "borrador",
  "cr.reviewPull": "Revisar",
  "cr.by": "de {login}",
  "cr.pull.reviewing": "Lyzard está revisando",
  "cr.pull.paused": "Lyzard en pausa",
  "cr.pull.failed": "La última revisión falló",
  "cr.pull.verdict.approve": "Aprobado por Lyzard",
  "cr.pull.verdict.comment": "Revisado por Lyzard",
  "cr.pull.verdict.request_changes": "Lyzard pide cambios",
  "cr.pull.outdated": "hay commits nuevos",
  "cr.pull.openFindings.one": "1 hallazgo abierto",
  "cr.pull.openFindings.other": "{count} hallazgos abiertos",
  "cr.pull.comment": "Ver la revisión",
  "cr.status.queued": "Por empezar",
  "cr.status.running": "En curso",
  "cr.status.done": "Listo",
  "cr.status.failed": "Falló",
  "cr.progress.collecting": "Leyendo los archivos de la rama…",
  "cr.progress.single": "Revisando el proyecto…",
  "cr.progress.part": "Revisando la parte {part} de {parts}…",
  "cr.progress.synthesis": "Escribiendo el informe final…",
  "cr.progress.recording": "Registrando el informe en Stellar…",
  "cr.waiting": "Esta página se actualiza sola.",
  "cr.refresh": "Actualizar ahora",
  "cr.reportTitle": "Revisión del proyecto",
  "cr.reportMeta": "{branch}, {date}, pedida por {login}",
  "cr.reportMetaSha": "{branch} en {sha}, {date}, pedida por {login}",
  "cr.risk.low": "Riesgo general bajo",
  "cr.risk.medium": "Riesgo general medio",
  "cr.risk.high": "Riesgo general alto",
  "cr.findings.one": "1 hallazgo",
  "cr.findings.other": "{count} hallazgos",
  "cr.scaleLabel": "Hallazgos por gravedad",
  "cr.architecture": "Arquitectura",
  "cr.strengths": "Puntos fuertes",
  "cr.findingsTitle": "Hallazgos",
  "cr.noFindings": "Lyzard no encontró nada que valga la pena reportar.",
  "cr.recommendations": "Por dónde empezar",
  "cr.recommendation": "Recomendación",
  "cr.severity.critical": "Crítico",
  "cr.severity.major": "Importante",
  "cr.severity.minor": "Menor",
  "cr.severity.nit": "Detalle",
  "cr.category.security": "seguridad",
  "cr.category.bug": "bug",
  "cr.category.reliability": "confiabilidad",
  "cr.category.performance": "rendimiento",
  "cr.category.architecture": "arquitectura",
  "cr.category.maintainability": "mantenibilidad",
  "cr.category.testing": "tests",
  "cr.category.documentation": "documentación",
  "cr.category.configuration": "configuración",
  "cr.category.dependencies": "dependencias",
  "cr.line": "línea {start}",
  "cr.lines": "líneas {start}–{end}",
  "cr.coverage": "Leyó {read} de {total} archivos ({chars} de {charsTotal} caracteres).",
  "cr.cost": "Esta revisión costó unos {cost}.",
  "cr.anchor.title": "Registro en Stellar",
  "cr.anchor.verified": "Registrado en Stellar {network} (registro #{seq}); este informe coincide con el registro.",
  "cr.anchor.mismatch": "Este informe no coincide con su registro en Stellar: lo cambiaron después de que Lyzard lo escribió.",
  "cr.anchor.unrecorded": "Este informe no está registrado en Stellar.",
  "cr.anchor.unknown": "No se pudo comprobar el registro en Stellar en este momento.",
  "cr.anchor.transaction": "Transacción",
  "cr.anchor.contract": "Contrato",
  "cr.failed": "La revisión no pudo terminar.",
  "cr.tryAgain": "Probar de nuevo",
  "cr.backToRepository": "Volver al repositorio",
  "cr.loadError": "No se pudo cargar esta página.",
  "cr.loadErrorHint": "La API de revisión de código no respondió. Probá de nuevo en un momento.",
  "cr.notConfigured": "Las acciones están desactivadas: falta la clave de sesión en el servidor.",
  "cr.notice.review-started":
    "Lyzard está revisando el pull request. El resultado aparece en el pull request en unos minutos.",
  "cr.notice.project-running": "Ya había una revisión del proyecto en curso en este repositorio: es esta. Cuando termine podés pedir otra.",
  "cr.notice.no-write": "Para eso necesitás permiso de escritura en este repositorio.",
  "cr.notice.signed-out": "Saliste de tu cuenta de GitHub.",
  "cr.notice.sign-in-failed": "GitHub no completó el ingreso. Probá de nuevo.",
  "cr.notice.session-ended": "Tu sesión de GitHub terminó. Volvé a entrar.",
  "cr.notice.not-found": "Ese repositorio no está disponible para vos.",
  "cr.notice.rate-limited": "Hiciste muchos pedidos seguidos. Esperá un momento y probá de nuevo.",
  "cr.notice.invalid-branch": "Esa rama no existe en el repositorio.",
  "cr.notice.forbidden": "No se pudo verificar este pedido. Recargá la página y probá de nuevo.",
  "cr.notice.github-unavailable": "GitHub no respondió. Probá de nuevo en un momento.",
  "cr.notice.not-configured": "La revisión de código todavía no está configurada en el servidor.",
  "cr.notice.server-error": "Algo falló del lado de Lyzard. Probá de nuevo en un momento.",
}

export type Es = typeof es

