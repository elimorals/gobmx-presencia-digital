# 05b · Hallazgos del bundle JS / WebView

Barrido **estático** del JavaScript decompilado en `decoded/assets/public/` (198 archivos,
Angular 9 + Ionic + Cordova, bundles `es5`/`es2015`). No se ejecutó la app ni se interceptó
tráfico. Cada hallazgo cita evidencia (`archivo:línea` o literal). Severidad = criterio del
analista, no CVSS. Complementa los docs `03-red-endpoints.md` (hosts) y
`05-cripto-sqlcipher-datos-locales.md` (cifrado local); **no** los reemplaza.

Nivel: **CONFIRMADO** = atado a código leído · **A-CONFIRMAR** = señal presente sin cadena clara
o que requiere dinámica.

---

## 1. Endpoints de la API — rutas concretas (CONFIRMADO)

El doc 03 fijó los **hosts base** pero dejó las rutas como "no determinadas estáticamente". El
análisis del chunk del `LicenseService` **sí** las resuelve con literales:

Archivo: `default~pages-get-license-get-license-module~pages-licenses-pages-Ferroviario-license-detail-artf-li~288c047c-es2015.js`

| Método (línea aprox.) | Ruta | Payload | Nivel |
|---|---|---|---|
| `fetchNativeLicense` (~47) | `${base_url}/v1/login/` | `{ password, expediente_medico }` | CONFIRMADO |
| `fetchToken` (~55) | `${base_url}/v1/tokens/` | `{ curp, expediente }` | CONFIRMADO |
| `fecthTokenLicense` (~61) | `${base_url}/v1/login/jwt/` | `{ nombre, apellidop, apellidom }` + header `Authorization: Bearer <token>` | CONFIRMADO |
| `fetchLicense` (~70) | `${base_url}/v1/login/` | `{ contrasena, expediente_medico }` | CONFIRMADO |

Rutas adicionales halladas por barrido de literales en los chunks: `/v1/SignUpUser/`, `/v1/Terms/`
(CONFIRMADO como literal; no se trazó el servicio que las consume).

`base_url` se resuelve desde `environment` (ver §2). Esto reconcilia el "qué queda abierto" de doc 03:
las rutas **no eran** inaccesibles, viven en el chunk perezoso del detalle de licencia.

---

## 2. Configuración de entorno embarcada (CONFIRMADO)

Archivo: `main-es2015.js:28-32`

```js
const environment = {
    production: false,
    base_url: "https://wslfd.sct.gob.mx/api"
    //base_url:'http://wslfdqa.apps.lab.sct.gob.mx/api'
};
```

- **`production: false` en el build distribuido** (CONFIRMADO). Mantiene rutas de depuración y
  deshabilita optimizaciones de producción de Angular. CWE-489 (código/rutas de depuración activos).
- **Endpoint de QA en claro, comentado** `http://wslfdqa.apps.lab.sct.gob.mx/api` (`main-es2015.js:31`)
  — CONFIRMADO. No activo (la app usa el de prod), pero filtra infraestructura del laboratorio
  interno de SCT y, por ser `http://`, sería cleartext si se reactivara. CWE-319 (latente) /
  CWE-200 (fuga de infraestructura). Ya señalado en doc 03; aquí se fija el `archivo:línea`.

---

## 3. Fuga de ruta de desarrollo / autoría (CONFIRMADO)

Archivo: `main-es2015.js:10`

```
module.exports = __webpack_require__(/*! C:\Users\Elena Orozco\Documents\SCT\applfd\src\main.ts */"zUnb");
```

La ruta absoluta de la estación de trabajo de desarrollo (incluye nombre de la desarrolladora y el
nombre interno del proyecto `applfd`) viaja en el bundle de producción. CWE-200 (exposición de
información sensible). Impacto bajo, higiene de build.

---

## 4. Almacenamiento local de credenciales — `password` y `pin` sin hash (CONFIRMADO)

Archivo: `common-es2015.js` — inserción del registro de usuario:

```sql
INSERT INTO user (name, lastName1, lastName2, curp, email, phone, password, pin)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
```

Y lectura posterior: `password = data.rows.item(0).password` (`common-es2015.js`).

- **La contraseña de la cuenta y el PIN se guardan como columnas `text` sin hash/salt**, junto a
  CURP, email y teléfono. CWE-312 (almacenamiento en claro de información sensible) / CWE-522
  (protección insuficiente de credenciales). **CONFIRMADO** a nivel de esquema y de inserción.
- **Matiz de cifrado en disco (cross-ref doc 05):** la base `sct.db` es **SQLCipher** cifrada con el
  PIN como llave. Por tanto, el fichero no está en claro *salvo* por dos condiciones ya documentadas
  en `05-cripto-sqlcipher-datos-locales.md`: (a) la llave es un PIN de 4–6 dígitos → espacio
  enumerable offline (Hallazgo 1 de doc 05); (b) existe una ruta `openDB()` sin llave que podría abrir
  la DB sin cifrar (Hallazgo 2 de doc 05, **A-CONFIRMAR** por dinámica). El hallazgo aquí es
  independiente de ese matiz: **almacenar password/PIN sin hash es incorrecto aun dentro de una DB
  cifrada**, porque al descifrarla quedan en claro. No se re-afirma "en claro en disco" sin la
  condición (a)/(b) de doc 05.

---

## 5. PII enviada a la red y persistida (CONFIRMADO)

- **En tránsito:** los POST de §1 envían `password`/`contrasena`, `expediente_medico`, `curp`,
  `expediente`, nombre y apellidos. Sobre TLS (host prod `https://`).
- **En disco (SQLite/SQLCipher):** `saveLicense` (`...288c047c-es2015.js:77`) hace
  `INSERT INTO licenses (...rfc,curp,num_licencia,num_expediente_med,nombre_titular...)` y guarda
  medios como base64: `INSERT INTO media (name,mime,value,license_id)` con `aux.base64`
  (probable foto/firma de la licencia). CONFIRMADO. Detalle de esquema en doc 05.

---

## 6. Fuga de datos a logcat (CONFIRMADO)

Archivo del `LicenseService` (`...288c047c-es2015.js`):

- `fetchLicense` (~71): `...tap((x) => console.log("TAP", x))` sobre la **respuesta de login**
  (contiene el objeto `licencia`).
- `fetchNativeLicense` (~50): `.catch(err => console.error("Error en login: ", JSON.stringify(err)))`
  — serializa el error de login (puede incluir el payload/credenciales) a logcat.

CWE-532 (inserción de información sensible en logs). En Android, cualquier app con permiso o un
dispositivo rooteado/depuración puede leer logcat. Nivel CONFIRMADO (código presente); el **contenido
exacto** que termina en log depende de la respuesta del servidor (A-CONFIRMAR el detalle).

---

## 7. Postura TLS (CONFIRMADO)

- Cliente HTTP: **`cordova-plugin-advanced-http`** (`nativeHttp`), sobre OkHttp nativo.
- **Sin pinning propio y sin desactivar validación.** El único `setServerTrustMode` hallado es la
  definición del wrapper ionic-native (`...(this, "setServerTrustMode", {}, arguments)`), no una
  llamada con `'nocheck'`/`'pinned'`. No hay `acceptAllCerts`/`setSSLCertMode`. Modo efectivo =
  `default` → valida contra el almacén del sistema. No se halló certificado embebido. Coincide con
  doc 03. CONFIRMADO.
- Parte de los POST usan el `HttpClient` de Angular (`this.http`, p. ej. `fetchLicense`), que viaja
  por el WebView, no por el plugin nativo. Mezcla de dos clientes HTTP. CONFIRMADO (observación).

---

## 8. Configuración de app / WebView (CONFIRMADO)

- `decoded/AndroidManifest.xml`: `android:allowBackup="true"` → la BD local (SQLCipher) y datos de
  la app son extraíbles vía `adb backup` en dispositivos que lo permitan. CWE-530 / superficie de
  exfiltración. CONFIRMADO.
- Manifest **sin** `usesCleartextTraffic` y **sin** `networkSecurityConfig`; `apktool.yml`:
  targetSdk 33 / minSdk 27 → en Android 9+ el cleartext queda **bloqueado por defecto** (el endpoint
  QA `http://` de §2 ni funcionaría). Postura de red más estricta que Tesorería. CONFIRMADO.
- Cordova `res/xml/config.xml`: `<access origin="*" />` → whitelist de navegación totalmente abierta.
  CWE-942. CONFIRMADO.

---

## 9. SDKs / terceros (parcial)

- Plugins Cordova (`cordova_plugins.js`): `advanced-http`, `app-version`, `file`, **`inappbrowser`**,
  `network-information`, `screen-orientation`, `statusbar`. CONFIRMADO. `inappbrowser` es superficie
  si se le pasan URLs no confiables (no se trazó su uso — A-CONFIRMAR).
- **Firebase** presente en smali (`smali/com/google/firebase/analytics`, y FCM por doc 03).
  **A-CONFIRMAR** su inicialización/uso real desde el JS (no se verificó init ni `project_id`).
- No se hallaron otros trackers (AppsFlyer, Facebook, Mixpanel, Sentry) en el JS. CONFIRMADO
  (ausencia verificada en bundles).

---

## Resumen de prioridad (capa JS/WebView)

| # | Hallazgo | Nivel | CWE |
|---|---|---|---|
| 4 | `password`/`pin` sin hash en tabla `user` | CONFIRMADO | 312/522 |
| 6 | Respuesta/errores de login a logcat | CONFIRMADO | 532 |
| 2 | `production:false` + endpoint QA en claro comentado | CONFIRMADO | 489/319/200 |
| 1 | Rutas de API resueltas (envían PII/credenciales) | CONFIRMADO | — |
| 8 | `allowBackup=true` + `access origin="*"` | CONFIRMADO | 530/942 |
| 3 | Ruta de build/autoría en bundle | CONFIRMADO | 200 |
| 7 | Sin pinning (pero sin desactivar validación) | CONFIRMADO | 295 (parcial) |

## Nota de alcance / divulgación responsable

Lectura estática del binario público que se posee. No se evaluó comportamiento en ejecución ni
validación del lado servidor. No se incluyen valores de PII reales. Lo marcado A-CONFIRMAR no se
afirma: requiere análisis dinámico (proxy MITM, inspección de la DB en dispositivo).
