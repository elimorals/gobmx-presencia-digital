# Análisis de familias no-Java — WebView, .NET, Unity (2026-12-01)

**Método:** análisis estático de apps cuyo stack el barrido Frida-Java no alcanza (WebView/Cordova,
.NET/Xamarin/MAUI, Unity/IL2CPP). Lectura de bundles JS, ensamblados .NET y metadata IL2CPP ya en
disco. Complementa [BARRIDO-DINAMICO-2026-12-01.md](BARRIDO-DINAMICO-2026-12-01.md) (que cubrió las
nativas Java). Cero ejecución, cero datos reales.

> **Rigor.** CONFIRMADO = atado a código/binario leído hoy. A-CONFIRMAR = señal sin ruta cerrada, o
> dato del análisis previo no re-verificable (binario gitignored/fuera de disco). No se afirma causa
> que la evidencia no fije. Los 2 hallazgos más graves (client_secret Tesorería, password/PIN en
> claro Licencia) se re-verificaron contra el archivo fuente.

---

## 1. WebView / Cordova

### 1.1 Tesorería-CDMX (pagos, Sec. Finanzas CDMX) — los hallazgos más graves

| Hallazgo | Evidencia | Nivel | CWE |
|----------|-----------|-------|-----|
| **client_secret OAuth2 hardcodeado** `3Yi1jmXE…⟨redactado, 40 chars⟩` (Laravel Passport, grant_type=password, client_id=5) en bundle público, app de pagos | `main.47d2e55682c06aa4.js` (objeto config); re-verificado por mí | **CONFIRMADO** | 798 |
| **Cleartext permitido para hosts de pago** (`tesoreriacdmx.finanzas.cdmx.gob.mx`, `sac.finanzas.cdmx.gob.mx`) en NSC | `evidence/apktool/res/xml/network_security_config.xml` | **CONFIRMADO** | 319 |
| **IP interna filtrada** `10.1.181.71` en NSC | íd. | **CONFIRMADO** | 200 |
| **JS externo de terceros en contexto de la app:** carga directa de `https://multicobros.banorte.com/.../jquery-3.3.1.js` y `checkoutV2.js` (jQuery 2018) | `index.html` | **CONFIRMADO** | 829 |
| `usesCleartextTraffic=true`, `allowBackup=true`, `<access origin="*"/>` | manifest + `config.xml` | **CONFIRMADO** | — |
| Backend `egbs5.com.mx` (gateway e-gobierno) y Adquira **prepro** | `decompiled/endpoints.txt` | **A-CONFIRMAR** (no atados a JS hoy) | — |

Endpoints confirmados (todos HTTPS): `tesoreriacdmx.finanzas.cdmx.gob.mx`, `siscorApis`, `siscorServices`,
`data.finanzas.cdmx.gob.mx/pagos/pagoToServer.php`, `SignatureBanorte`, BBVA `paymentbbva.html`.
Config remota en runtime vía `/appconfig`. Pagos delegados a pasarelas bancarias (no captura tarjeta propia).
**Cruce:** `egbs5.com.mx` confirma el **clúster C** (vendor compartido con Japay-Yucatán) del MAPA.

### 1.2 Licencia Digital SCT (`mx.sct.licencia`)

| Hallazgo | Evidencia | Nivel | CWE |
|----------|-----------|-------|-----|
| **Password y PIN de usuario guardados SIN HASH** dentro de la BD (junto a CURP, email, teléfono) | `common-es2015.js` `INSERT INTO user (...password,pin...)`; re-verificado | **CONFIRMADO** | 312 |
| `allowBackup=true` → la BD es exfiltrable por `adb backup` | `decoded/AndroidManifest.xml` | **CONFIRMADO** | 522 |
| Datos de licencia (RFC, CURP, num_licencia, expediente médico) + imágenes base64 en la BD | `...288c047c-es2015.js:77` `saveLicense` | **CONFIRMADO** | 312 |

> **Matiz de rigor (SQLCipher):** `sct.db` **está cifrada con SQLCipher** (ver `REA-Licencia/05-cripto-sqlcipher-datos-locales.md`): la clave AES se deriva por PBKDF2, pero del **PIN del usuario (baja entropía)**. Por tanto el defecto CWE-312 es que `password`/`pin` se guardan **sin hashear dentro de la BD** (no "texto plano en disco incondicional"); la protección depende de una llave de bajo dominio. El matiz no cambia la gravedad: con el PIN, o por fuerza bruta del PIN, se recuperan las credenciales; `allowBackup=true` facilita sacar la BD.
| Endpoint **QA interno en claro** (comentado) `http://wslfdqa.apps.lab.sct.gob.mx/api` + `production:false` en build de tienda | `main-es2015.js:28-32` | **CONFIRMADO** | 319/489 |
| Fuga de ruta de dev `C:\Users\Elena Orozco\...\applfd\src\main.ts` | `main-es2015.js:10` | **CONFIRMADO** | 200 |
| Fuga de login a logcat (`console.log`/`console.error` sobre respuesta de login) | `...es2015.js:~52,75` | **CONFIRMADO** | 532 |
| `<access origin="*"/>`, plugin `inappbrowser` | `config.xml`, `cordova_plugins.js` | **CONFIRMADO** | — |

Backend producción (HTTPS): `https://wslfd.sct.gob.mx/api` (rutas `/v1/login/`, `/v1/login/jwt/`,
`/v1/tokens/`, `/v1/SignUpUser/`). **Sin pinning** (plugin `cordova-plugin-advanced-http` en modo que valida).
**Sin trust-all.** Firebase Analytics presente en smali (A-CONFIRMAR su uso).

> **Cruce dinámico:** el MITM de hoy capturó en logcat que Licencia **hace un request HTTPS al arranque**
> vía `Cordova-Plugin-HTTP` que **falló con `CertPathValidatorException: Trust anchor not found`** →
> el plugin valida estrictamente (no confió en la CA de mitmproxy). Confirma el `base_url` estático y que
> la app no está 100% gated: llama al backend al abrir.

---

## 2. .NET / Xamarin / MAUI

**Matriz clave — ¿el MITM (proxy + CA de sistema) captura su tráfico?**

| App | Stack | HttpHandler | ¿MITM lo capta? | TLS | Cleartext |
|-----|-------|-------------|-----------------|-----|-----------|
| **IMSS** | Xamarin clásico (Mono) | **managed/Mono** (A-CONF) | **NO** (ignora proxy; requiere repackaging) | sin pinning; **login HTTP** | **sí, global sin NSC** (CWE-319) |
| **ICVNL** | .NET MAUI (net10) | **AndroidMessageHandler** | **SÍ** (sin pinning) | estándar | flag true, API HTTPS |
| **CFE-Prov** | Xamarin clásico | HttpClientHandler→AndroidClientHandler (A-CONF) | probablemente sí | estándar | solo 2 IPs internas en NSC |
| **Gasoapp** | Xamarin clásico | AndroidClientHandler (A-CONF) | probablemente sí | estándar | **denegado por default** |

### 2.1 IMSS Digital (`st.android.imsspublico`) — la peor postura del lote
- **HTTP en claro (CWE-319) CONFIRMADO** en `decompiled/endpoints.txt`: `http://siap.imss.gob.mx/.../api/auth/login`
  (login de pensionados RJP), `.../rjp/supervivencia`, `http://chktback.imss.gob.mx/.../login`,
  `http://tspi.imss.gob.mx/.../incapacidad/registro`. El token del login por HTTP autoriza expediente
  clínico/laboratorio/violencia familiar (que sí van por HTTPS) → captura del token en Wi-Fi pública compromete todo.
- `usesCleartextTraffic="true"` sin NSC (`AndroidManifest.xml:49`) — **CONFIRMADO**.
- IP pública hardcodeada `https://201.149.45.42/Chat_Yo_Decido/`; entornos QA/preprod en prod (`cds-qa...`, `facetec-preprod...`).
- **KYC a terceros, biometría de derechohabientes:** Mati/MetaMap, FaceTec, **Acuant con infra EU (`eu.*.acuant.net`)** —
  datos biométricos fuera de MX (clúster E). Lee INE (OCR), pasaporte (NFC), CURP, rostro, voz.
- HttpHandler managed → **MITM estándar no lo captura** (A-CONFIRMAR el tipo literal; inferido de que no respetó el proxy en prueba previa).

### 2.2 ICVNL — el más fácil de capturar
- `AndroidMessageHandler` (default MAUI) → interceptable con CA de sistema, **sin pinning** (grep de bypass = vacío en `ICV_APP.dll`). CONFIRMADO.
- Único backend: `https://agencias.icvnl.gob.mx:1046/appmovilapiseg/...` (HTTPS puerto 1046). WebView con puente JS `invokeCSharpAction`.
- Sin secretos embebidos. `allowBackup=true`.

### 2.3 CFE-Proveedores (DemoCFE)
- **IPs internas RFC1918 en NSC** (`10.4.70.22`, `10.220.1.71`) — topología interna CFE en build público (CWE-200). CONFIRMADO.
- Endpoints HTTPS oficiales `enlacesec.cfe.mx`, `msc.cfe.mx`. B2G proveedores, PII baja. DLL ausente → TLS "sin bypass" es A-CONFIRMAR.

### 2.4 Gasoapp (CRE) — la mejor postura
- Cleartext **denegado por default** (sin NSC, targetSdk 29), cero secretos, cero bypass TLS (grep en ambos .bin = vacío). CONFIRMADO.
- 3 BaseUrls HTTPS, pero **QA dejado en prod** (`api-gasoapp-qa.cre.gob.mx`) y **dominio Azure crudo** (`...azurewebsites.net`). Build EOL 2020.

---

## 3. Unity / IL2CPP

### BilletesMx (`org.banxico.dge.movil`, Lotería Nacional)
- **Clase de validación de certificados a nivel app:** `AcceptAllCertificatesSignedWithASpecificKeyPublicKey : CertificateHandler`,
  cableada a `NetworkController` (que baja `/billetesMX.json`). Evidencia: `decompiled/il2cppdumper-out/dump.cs:231644-231653`, RVA `0xD37CAC`.
- **CONFIRMADO** que la clase existe. **A-CONFIRMAR** si hace pinning real o accept-all (CWE-295): el cuerpo de
  `ValidateCertificate` no está decompilado y **no hay clave pública (PUK) embebida** como literal (barrido negativo). El nombre
  es el del ejemplo de pinning del manual de Unity. Resolver: leer el nativo en `0xD37CAC` o MITM.
- Confirmaciones: **cero API keys/tokens embebidos** en libil2cpp/metadata/bundle; sin SDKs de terceros nuevos (toda telemetría es Unity);
  el host del catálogo (`hostUrl`) sigue sin aparecer como literal (es `readonly string`, se compone en runtime).

---

## 4. Patrones sistémicos nuevos (para el MAPA)

1. **Credenciales expuestas en el artefacto (CWE-798/312):** client_secret OAuth2 de Tesorería (hardcodeado en bundle público);
   password/PIN de Licencia guardados **sin hash** en la BD (cifrada con SQLCipher, pero con llave derivada del PIN de baja entropía).
   Nuevo respecto al clúster A (trust-all): aquí el defecto es **credencial embebida/mal almacenada**, no validación TLS.
2. **Muro .NET managed:** apps Xamarin clásico con handler Mono (IMSS) **ignoran el proxy del sistema** → el MITM estándar no las captura; requieren repackaging o CA en el store managed. Define la técnica de captura por app.
3. **IPs internas RFC1918 en builds públicos (CWE-200):** CFE (`10.4.70.22`, `10.220.1.71`), Tesorería (`10.1.181.71`) — amplía el clúster F.
4. **QA/preprod en producción (CWE-489):** SCT Licencia, Gasoapp, IMSS — amplía el clúster G.
5. **egbs5.com.mx confirmado en Tesorería** → refuerza el clúster C (vendor cross-gobierno con Japay-Yucatán).

---

**Fuente:** análisis de los bundles/binarios en `REA-*/decoded/`, `REA-*/evidence/`, `REA-*/decompiled/`.
Detalle por app en los docs `REA-<app>/` (hallazgos-js-webview / hallazgos-dotnet / cert-handler).
