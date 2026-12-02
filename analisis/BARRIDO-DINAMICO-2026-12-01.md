# Barrido dinámico con Frida — corpus nativo (2026-12-01)

**Fecha:** 2026-12-01
**Método:** instrumentación en runtime con Frida sobre emulador rooteado, hook Java genérico
(`SSLContext.init`, `X509TrustManager.checkServerTrusted`, `HostnameVerifier`,
`OkHttpClient$Builder`, `Retrofit$Builder.baseUrl`). Observación pasiva — no se modifica la app,
no se fabrican credenciales, no se tocan backends vivos.
**Objetivo:** confirmar en runtime lo que el análisis estático predijo (antipatrón TLS trust-all,
endpoints, cleartext) para las apps **nativas Java/Kotlin** del corpus.

> **Nota de rigor.** Evidencia marcada **CONFIRMADO** (capturado en runtime), **A-CONFIRMAR**
> (no obtenido en este barrido, por qué), o causa **no identificada** cuando la evidencia no la
> fija. No se reporta una causa que la evidencia no identifique.

---

## 1. Entorno

| | |
|---|---|
| Emulador | AVD `rooted36` — Android SDK 36, arm64-v8a puro (sin 32-bit), google_apis, root por `adb root` |
| frida-server | 17.24.3 en `/data/local/tmp/` (coincide con el host) |
| Teléfono físico | descartado: Motorola variante China Mobile `cmcc`, bootloader bloqueado, no rooteable |
| Fuente de binarios | APKPure vía `apkeep` (Play no entrega APK sin cuenta Google; sí confirma que las 25 siguen publicadas) |

**Fricción resuelta (Frida 17):** el global `Java` ya no existe en un script plano cargado por la
API Python cruda. Solo el **CLI `frida`** (frida-tools) bundlea los bridges. Barrido no-interactivo:
`( sleep 11; echo exit ) | timeout 19 frida -U -f <pkg> -l tls-barrido.js`.

---

## 2. Corpus barrido

26 apps instrumentadas (23 del corpus nativo instaladas + Chiapas, Orbana, CFE ya presentes).
De las 25 nativas del corpus, **5 resultaron Unity/IL2CPP** (BilletesMx, CONALITEG,
Directorio-INEGI, Lotería, y un falso positivo inverso: JMAS **sí** es Java con Retrofit pese al
grep de Unity) — el hook Java no alcanza su lógica TLS.

---

## 3. Hallazgos CONFIRMADOS en runtime

### 3.1 Endpoints de producción capturados en vivo

| App | Endpoint (runtime) | Cruce |
|-----|--------------------|-------|
| **JMAS** (`mx.gob.jmasmovil`) | `http://201.147.15.185:21001` | **Hallazgo NUEVO** — 2º Retrofit por **HTTP en claro**, no visto en el estático. Ver §3.1.1 |
| **Licencia EDOMEX** (`mx.com.cosmocolor.movapp`) | `https://api2.licenciamanejo.com/edomex/appmov/` | Confirma backend Cosmocolor (clúster B/C) en runtime |
| **Licencia Jalisco** (`mx.com.cosmocolor.movapp.jal`) | `https://api1.licenciamanejo.com/multi/appmov/` | Confirma backend Cosmocolor (clúster B/C) en runtime |
| **Descarga Cultura UNAM** (`mx.unam.codc.android.descargaculturaunam`) | `https://descargacultura.unam.mx/` | HTTPS correcto |

#### 3.1.1 JMAS — segundo endpoint HTTP en claro (hallazgo nuevo, matiza el estático)

El estático marcó a JMAS como **la app más limpia del acervo**: un solo `Retrofit` con
`BASE_URL = https://jmaschih.gob.mx/jmas` (HTTPS, dominio oficial), sin cleartext, sin trust-all
(doc `REA-JMAS/03-red-tls.md`). **El barrido reveló un segundo `Retrofit` que el estático no vio**,
construido al arranque hacia `http://201.147.15.185:21001` — **HTTP en claro**.

- **Atribución a JMAS: ALTA.** La IP `201.147.15.185` es **vecina directa** de
  `jmaschih.gob.mx` → `201.147.15.183` (mismo bloque `/24`, hosting Uninet/Telmex Chihuahua,
  reverse `static.customer-201-147-15-185.uninet-ide.com.mx`). Un SDK de terceros no usaría la IP
  contigua al backend municipal de Chihuahua.
- **Por qué el estático no lo vio:** el decompilado guardado de JMAS es **parcial** (solo
  `networkmodule.java`, el provider del `BASE_URL` oficial). Este segundo cliente vive en otra clase
  no extraída.
- **Nivel de evidencia:** **CONFIRMADO** que la app *construye* ese `Retrofit` HTTP en runtime
  (hook sobre `Retrofit$Builder.baseUrl`). **A-CONFIRMAR** que *envía* tráfico real ahí (se capturó
  la construcción del cliente, no un request — gated como el resto).
- **Implicación:** JMAS deja de ser "100% limpia en runtime". Revisar qué datos viajan por ese
  canal `:21001` sin TLS. Actualiza el hallazgo positivo de `REA-JMAS` (ver `REA-JMAS/08-dinamico.md`).

### 3.2 El muro: trust-all es lazy (0 confirmaciones en runtime)

**Ninguna** app ejecutó `checkServerTrusted` durante el barrido → **cero trust-all confirmados en
vivo**. Causa confirmada: el cliente TLS inseguro
(`getUnsafeOkHttpClient`/`ServiceGenerator.createService`) se construye **al primer request**, que
está **detrás de login/formulario**. El barrido de arranque capta el endpoint (construido en
`Application.onCreate`) pero no la llamada. Confirmar el trust-all en vivo exigiría
**credenciales/folios reales**, que no se fabrican (regla del proyecto).

→ **El trust-all del clúster A sigue CONFIRMADO por el estático; el dinámico no lo contradice ni
lo re-confirma sin login.** Consistente con la nota del 2026-11-18 (Chiapas).

---

## 4. Clasificación de arranque (26 apps)

**Arrancan y montan hooks (18):** Cosmocolor EDOMEX/Jalisco/Chiapas, JMAS, CoDi-Banxico, BanjeCel,
Apoyo-Ciudadano-INE, GN-Reporta, Alerta-Veracruz, Bienvenido-México, Descarga-Cultura-UNAM,
Valida-INE-QR, CFE-Contigo, Mujer-Alerta-Veracruz, + las Unity (CONALITEG, Directorio-INEGI,
Lotería, BilletesMx).

**No persisten (8):**

| App | Causa (verificada) |
|-----|--------------------|
| Aguascalientes (`mx.gob.ags.refrendo`) | **Detección root/emulador** — muere con y sin Frida tras reboot limpio. Mecanismo exacto no leído del código |
| FiREL (`gob.mx.android.firel`) | **Detección root/emulador** — íd. (es el "A-CONFIRMAR" del clúster A; sigue sin confirmar) |
| Infonavit (`com.infonavit.micuentainfonavit`) | **Detección root/emulador** — muere desde el primer arranque, consistente |
| ProcurApp (`mx.gob.pgjguanajuato.procurapp`) | **NO es anti-root**: vive, parada en `GrantPermissionsActivity`; `frida -f` hace timeout. Endpoint ya capturado la 1ª vez: `webservice.fgeguanajuato.gob.mx/WS_SERVICIOS_FGE/api/Procurapp/` |
| App-CDMX, Hidalgo, AforeMóvil | **No instalables** (ver §5) |
| Orbana/Qrobus | Flutter con PairIP (requiere bypass de license-check; fuera del hook Java) |

> **Honestidad sobre la causa anti-root.** Se afirma "detección root/emulador" porque las 3 apps
> mueren **también sin Frida** tras un reinicio limpio del emulador (descartado: saturación,
> frida-server degradado, estado acumulado). El **mecanismo** (SafetyNet, Play Integrity, check de
> `su`/propiedades del emulador) **no se leyó del código** en este barrido — queda como categoría,
> no como mecanismo probado.

---

## 5. Apps no instalables desde APKPure

App-CDMX (`mx.gob.cdmx.adip.apps`), Hidalgo (`mx.gob.hidalgo.nomasextorsion`),
AforeMóvil (`mx.com.procesar.aforemovil`): el xapk de APKPure trae **solo libs armeabi_v7a**
(32-bit) → `NO_MATCHING_ABIS` en el emulador arm64 puro. Re-bajar con
`-o 'acknowledge_dangers=true,arch=arm64-v8a'` da la variante arm64 pero entonces el xapk trae **una
sola densidad** (≠ 420 del emulador) → `MISSING_SPLIT`. Instalables en un device físico arm64 o con
un set APKs completo (arm64 + densidad 420/nodpi). AforeMóvil además tiene anti-instrumentación Daon
(`toolChecker`/`FaceToolChecker`).

---

## 6. Qué sigue (si se decide continuar)

1. **Bypass anti-root** (script Frida de root-detection) para Aguascalientes, FiREL, Infonavit —
   único camino para instrumentarlas. FiREL resolvería el "A-CONFIRMAR" del clúster A.
2. **ProcurApp por attach** (no spawn) para capturar más allá del endpoint ya obtenido.
3. **App-CDMX / Hidalgo / AforeMóvil**: conseguir el APKs arm64 completo o un device físico.
4. **Muro de login**: los trust-all lazy solo se confirman en vivo disparando un request con
   folio/credencial real — fuera del alcance ético del proyecto.

---

**Artefactos:** script [`analisis/frida/tls-barrido.js`](frida/tls-barrido.js) + runner
[`analisis/frida/barrer.sh`](frida/barrer.sh) + [`RESUMEN-barrido-2026-12-01.tsv`](frida/RESUMEN-barrido-2026-12-01.tsv).
Binarios en el SSD `/Volumes/PortableSSD/apps-gobmx-mx/apks/descarga-2026-12-01/` (no versionados).
Ver [MAPA-PROVEEDORES-SDK.md](MAPA-PROVEEDORES-SDK.md) §Análisis dinámico.
