# 06b · Hallazgos del bundle JS / WebView

Barrido **estático** del JavaScript decompilado en `evidence/apk/assets/public/` (255 archivos,
Angular moderno con chunks hash + Cordova/`cordova.js` + `index.html`). No se ejecutó la app ni se
interceptó tráfico. Cada hallazgo cita evidencia (`archivo` + literal). Severidad = criterio del
analista, no CVSS. Complementa `03-red-endpoints.md`, `04-autenticacion.md`,
`05-pagos-banorte-bbva.md` y `08-hallazgos-seguridad.md`; **no** los reemplaza. Donde un hallazgo ya
está en doc 08, aquí se fija la evidencia a nivel de código JS/WebView.

Nivel: **CONFIRMADO** = atado a código leído · **A-CONFIRMAR** = señal presente sin cadena clara.

---

## 1. `client_secret` de OAuth2 hardcodeado + flujo ROPC (CONFIRMADO — ALTA)

Archivo: `main.47d2e55682c06aa4.js` — objeto de configuración global:

```js
passport:{ grant_type:"password", client_id:5,
           client_secret:"3Yi1jmXE…⟨redactado, 40 chars⟩" }
```

Uso en el login (mismo archivo):

```js
M={ grant_type:"password", client_id:Q.N.passport.client_id,
    client_secret:Q.N.passport.client_secret,
    login:S, password:T.password.trim(), rememberme:T.rememberme };
return this.http.post(`${Q.N.apiUrl}/api/auth/login`, M).toPromise()
```

- **`client_secret` de 40 chars (patrón Laravel Passport) embebido en el bundle público** + flujo
  **Resource Owner Password Credentials** (`grant_type:"password"`). CWE-798 (credenciales
  hardcodeadas) / CWE-522. CONFIRMADO con literal. Un secreto de cliente en un binario público no es
  secreto: permite suplantar al cliente oficial contra el endpoint de token.
- **Endpoint de login resuelto:** `${apiUrl}/api/auth/login` =
  `https://tesoreriacdmx.finanzas.cdmx.gob.mx/tesoreriacdmx/public/api/auth/login`. CONFIRMADO.
- Ya documentado en doc 04/08 (#2). Aquí se fija el literal exacto y el endpoint de consumo.

---

## 2. Mapa de endpoints embarcado (CONFIRMADO)

Archivo: `main.47d2e55682c06aa4.js` — objeto `environment` (todos HTTPS):

| Clave | URL |
|---|---|
| `apiUrl` | `https://tesoreriacdmx.finanzas.cdmx.gob.mx/tesoreriacdmx/public` (login: `/api/auth/login`) |
| `apiVersion` | `.../tesoreriacdmx/public/api` |
| `apiUrlSiscor` | `.../siscorApis/public/api/` |
| `apiUrlCurp` | `.../siscorApis/public/api/regcsfpreval` (validación CURP) |
| `apiAdeudosTenencia` | `.../siscorServices/public/api/v1/adeudostenenciaplaca` |
| `apiFinanzas` | `.../srp/public/api/obtenerCamposPorLineaCaptura` |
| `apiUrlBanorte` | `.../api/SignatureBanorte` |
| `apiFormatos` / `urlRespuesta` | `https://data.finanzas.cdmx.gob.mx` + `/pagos/pagoToServer.php` |
| `apibbvaResponsePaymentIP` | `https://sac.finanzas.cdmx.gob.mx/paybbva/paymentbbva.html` |
| `apiRecibosApp` | `https://sac.finanzas.cdmx.gob.mx/tesoreriacdmx/public` |
| `url` | `https://127.0.0.1:800` (placeholder/local embarcado) |

CONFIRMADO. Coincide con doc 03. `url:"https://127.0.0.1:800"` es un resto de config local.

---

## 3. Configuración remota en runtime — `appconfig` (CONFIRMADO)

Archivo: `main.47d2e55682c06aa4.js`

```js
loadConfig(){ return this.http.get(this.configUrl).pipe( retry(3), catchError(()=>of(null)),
              tap(M=>{this.config=M}) ) }
getConfig(){ return this.config }
```

`configUrl` = `.../siscorApis/public/api/appconfig`. La app **descarga su configuración desde el
servidor al arranque** y la guarda en `this.config`. CONFIRMADO. Observación de superficie: el
comportamiento/endpoints efectivos quedan parcialmente **controlados por el servidor** en runtime; si
ese canal se compromete (ver §5, cleartext permitido), la config puede alterarse. El alcance exacto
de lo que `appconfig` puede cambiar es **A-CONFIRMAR** (no se obtuvo la respuesta del endpoint).

---

## 4. JS de terceros cargado en el WebView (CONFIRMADO)

Archivo: `evidence/apk/assets/public/index.html`

```html
<script src="https://multicobros.banorte.com/orquestador/resources/js/jquery-3.3.1.js"></script>
<script src="https://multicobros.banorte.com/orquestador/lightbox/checkoutV2.js"></script>
```

- **Carga directa de código remoto de Banorte** (lightbox de pago `checkoutV2.js`) en el contexto de
  la app. CWE-829 (inclusión de funcionalidad desde fuente controlada por un tercero). El dominio es
  del banco, pero el script se ejecuta con el DOM/estado de la app de pagos. CONFIRMADO.
- **jQuery 3.3.1** (2018) — componente desactualizado con CVEs conocidos en ramas antiguas. CWE-1104
  (uso de componente no mantenido/desactualizado). CONFIRMADO (versión en el `src`).
- **Pusher** (tiempo real): `main.*.js` → `cdn_http:"http://js.pusher.com", cdn_https:"https://..."`.
  Es el default de la propia librería Pusher (elige `https` en contexto seguro). CONFIRMADO; riesgo
  bajo salvo que se cargue en contexto inseguro.

---

## 5. Postura TLS — cleartext permitido en hosts de pago (CONFIRMADO — ALTA)

`evidence/apktool/AndroidManifest.xml`: `android:usesCleartextTraffic="true"`,
`android:allowBackup="true"`, `android:networkSecurityConfig="@xml/network_security_config"`.
`apktool.yml`: targetSdk 36 / minSdk 26.

`evidence/apktool/res/xml/network_security_config.xml`:

```xml
<domain-config cleartextTrafficPermitted="true">
  <domain includeSubdomains="true">10.1.181.71</domain>
  <domain includeSubdomains="true">tesoreriacdmx.finanzas.cdmx.gob.mx</domain>
  <domain includeSubdomains="true">sac.finanzas.cdmx.gob.mx</domain>
  <domain includeSubdomains="true">server.arcgisonline.com</domain>
</domain-config>
```

- **Cleartext explícitamente habilitado para los dominios de pago** (`tesoreriacdmx...`, `sac...`).
  Aunque las URLs del bundle usan `https://`, la política de red permite degradar a HTTP en hosts que
  manejan datos de pago/PII. CWE-319. CONFIRMADO. Ya en doc 08 (#3); aquí con el XML literal.
- **IP interna `10.1.181.71`** (RFC 1918) en la whitelist de cleartext → fuga de topología interna.
  CWE-200. No hay evidencia de que el bundle la invoque (no aparece en el JS) → canal **no**
  confirmado, fuga **sí**. CONFIRMADO (fuga) / A-CONFIRMAR (uso).
- **Sin certificate pinning** en ningún punto (no hay `<pin-set>`/`<pin>`/`sha256/` en recursos ni en
  JS). CWE-295 (validación de certificado sin pinning para app de pagos). CONFIRMADO.
- `android:allowBackup="true"` → datos de la app extraíbles vía `adb backup`. CWE-530. CONFIRMADO.
- Cordova `config.xml`: `<access origin="*" />`. CWE-942. CONFIRMADO.

---

## 6. PII y pagos (CONFIRMADO)

- **Login** envía `login` + `password` (claro, sobre TLS) junto al `client_secret` de §1.
- **Cambio de correo** (`cambiarCorreo`, `main.*.js`) envía `{ login, nuevo_email, password }` con
  header `X-Requested-With: XMLHttpRequest`, `Content-Type: application/json`. CONFIRMADO.
- **PII recolectada** (campos en `main.*.js`): `curp`, `rfc`, `email`, `telefono`, `nombre`, `placa`,
  línea de captura. Consulta CURP contra `regcsfpreval`; adeudos de tenencia por placa.
- **Almacenamiento de sesión:** Ionic Storage con `secureStorageDriver` y fallback
  `localStorageWrapper`; `storage.set("auth"...)`, `"account"`, `"usuario"`, `"cuentas"`. El driver
  **efectivo** en runtime (secure vs localStorage no cifrado del WebView) es **A-CONFIRMAR** (depende
  de disponibilidad del driver nativo en el dispositivo).
- **Pagos:** la app **no** captura datos de tarjeta propios; delega a pasarelas bancarias —
  `SignatureBanorte`, `PagoBanorteConfirma`, BBVA `paymentbbva.html`, `pagoToServer.php` (literales en
  los chunks). CONFIRMADO. Detalle en doc 05.

---

## 7. Endpoints de terceros/pre-prod — solo en artefacto previo (A-CONFIRMAR en este análisis)

El artefacto `decompiled/endpoints.txt` del repo lista además:
- `https://prepro.adquiracloud.mx/clb/endpoint/flapMexico` (pasarela Adquira, host **preproducción**).
- `https://www.egbs5.com.mx/egobierno/operacion/respuesta.jsp` (gateway e-gobierno de terceros).

Están documentados como **CONFIRMADOS en doc 03/08** del repo. Sin embargo, **en mi barrido del JS
actual (`*.js`/`index.html`) no los localicé**; probablemente provienen de páginas remotas cargadas
en WebView o de una versión previa recogida por el tooling que generó `endpoints.txt`. Por rigor, a
nivel de **este** análisis los marco **A-CONFIRMAR** (no atados a un literal que yo leyera hoy). No se
contradice doc 03/08; se acota la fuente de la evidencia.

---

## Resumen de prioridad (capa JS/WebView)

| # | Hallazgo | Nivel | CWE |
|---|---|---|---|
| 1 | `client_secret` OAuth2 hardcodeado + ROPC | CONFIRMADO | 798/522 |
| 5 | Cleartext permitido en hosts de pago + IP interna, sin pinning | CONFIRMADO | 319/200/295 |
| 4 | JS externo Banorte + jQuery 3.3.1 en WebView | CONFIRMADO | 829/1104 |
| 3 | Config remota `appconfig` en runtime | CONFIRMADO | — |
| 5 | `allowBackup=true` + `access origin="*"` | CONFIRMADO | 530/942 |
| 6 | Sesión con fallback a localStorage no cifrado | A-CONFIRMAR | 312 (posible) |
| 7 | Endpoints prepro/egbs5 (solo en endpoints.txt) | A-CONFIRMAR | 200 (posible) |

## Nota de alcance / divulgación responsable

Lectura estática del binario público que se posee. No se evaluó comportamiento en ejecución, la
validación del lado servidor ni la explotabilidad real del `client_secret`. Valores secretos quedan
en `evidence/` (no versionado), no en esta documentación salvo cuando ya eran públicos en el bundle y
son necesarios como evidencia. Lo marcado A-CONFIRMAR no se afirma.
