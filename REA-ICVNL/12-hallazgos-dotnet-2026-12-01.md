# 12 — Hallazgos .NET (pase 2026-12-01)

Pase estático de verificación centrado en **tipo de HttpHandler, postura TLS, endpoints,
secretos y PII**. No se ejecutó la app ni se tocó emulador.

> **Alcance / rigor.** El ensamblado propio **`evidence/assemblies/ICV_APP.dll` SÍ está en disco**
> y se **re-verificó byte a byte hoy** (extracción de strings UTF-16/UTF-8 del PE). Los hallazgos
> van **CONFIRMADO** salvo el tipo de handler, que es default de framework (no instanciado
> explícitamente) → **A-CONFIRMAR** bien soportado.

## H-D1 — HttpHandler: AndroidMessageHandler (default .NET MAUI Android)
- **Nivel:** A-CONFIRMAR (default de framework; no hay handler explícito en el binario).
- **Qué:** `ICV_APP.dll` usa `System.Net.Http.HttpClient` **sin instanciar ningún handler**. Un
  barrido del PE por `AndroidMessageHandler|AndroidClientHandler|SocketsHttpHandler|HttpClientHandler|ServicePointManager`
  dio **vacío**: no hay override. En .NET MAUI sobre Android, el handler por defecto es
  **`AndroidMessageHandler`** (stack de Android / OkHttp).
- **Implicación MITM:** **SÍ interceptable con MITM + CA de sistema** (no hay pinning, H-D3). Es
  la app más fácil de capturar de las cuatro. La versión de MAUI observada es `10.0.0.0`.
- **Evidencia:** `evidence/assemblies/ICV_APP.dll` (barrido de handlers = vacío; literales
  `Microsoft.Maui.Controls ... Version=10.0.0.0`); doc 02 (pila .NET MAUI).

## H-D2 — Endpoint único HTTPS en puerto no estándar 1046
- **Nivel:** CONFIRMADO (re-verificado en binario).
- **Qué:** base única de la API nativa:
  `https://agencias.icvnl.gob.mx:1046/appmovilapiseg/SeguridadContribuyenteController/` —
  **HTTPS puerto 1046** (no 443). 16 acciones POST JSON (`Login`, `GeneraToken`, `ObtenerVeh`,
  `ObtenerLicBio`, `ImgLicencia`, `AgregaLicencia`, `UrlPortal`, `UrlTramite`…).
- **No** hay endpoints `http://` de datos en el binario.
- **Evidencia:** `evidence/assemblies/ICV_APP.dll` (literal de base + `ICV_APP.ISeguridad`);
  doc 03.

## H-D3 — Postura TLS: validación estándar, sin bypass, sin pinning
- **Nivel:** CONFIRMADO (re-verificado en binario).
- **Qué:** barrido de `ServerCertificateCustomValidationCallback`, `DangerousAcceptAnyServerCertificateValidator`,
  `RemoteCertificateValidationCallback`, `ServerCertificateValidation` en `ICV_APP.dll` = **vacío**.
  No hay desactivación de validación (contrasta con Infonavit `getUnsafeOkHttpClient`). Tampoco
  hay certificate pinning.
- **Impacto:** sin la red de seguridad del pinning, un CA comprometido/inyectado permite MITM
  (H-D1). Para PII vehicular/identidad, el pinning sería recomendable.
- **Evidencia:** `evidence/assemblies/ICV_APP.dll` (barrido = vacío); doc 03.

## H-D4 — WebView con URL del servidor + puente JS bajo cleartext global
- **Nivel:** CONFIRMADO (flags) / A-CONFIRMAR (comportamiento WebView) · **CWE-319 / CWE-749**.
- **Qué:** `android:usesCleartextTraffic="true"` sin NSC + `ICustomWebView` que carga URLs que
  **devuelve el servidor** (`UrlPortal`/`UrlTramite`), expone puente `invokeCSharpAction`→C# y
  tiene helpers blob→archivo y acceso a cámara/liveness. Si una carga ocurriera sobre HTTP o con
  contenido mixto, un MITM podría inyectar JS que invoque el puente. **No hay evidencia de que
  suceda** (las URLs se resuelven en runtime; la API nativa es HTTPS).
- **Evidencia:** `AndroidManifest.xml:24` (`usesCleartextTraffic="true"`, sin
  `networkSecurityConfig`); docs 03, 07.

## H-D5 — Secretos: ninguno embebido; sin cripto de aplicación
- **Nivel:** CONFIRMADO (re-verificado en binario).
- **Qué:** barrido de `apikey|api_key|bearer|secret|clientsecret|x-api` dio solo coincidencias
  del **"token de atención" generado en runtime** (`GeneraToken`, `ResTokenEntity`,
  `TokenRequest`), no credenciales hardcodeadas. Sin uso de `System.Security.Cryptography` (solo
  Base64) → la confidencialidad depende por completo de HTTPS.
- **Evidencia:** `evidence/assemblies/ICV_APP.dll` (barrido secretos = solo app-domain tokens);
  doc 08.

## H-D6 — PII vehicular/identidad + allowBackup=true + INSTALL_PACKAGES
- **Nivel:** CONFIRMADO (manifest) · **CWE-312** (almacenamiento en claro de datos sensibles).
- **Qué:** maneja licencia de conducir (con imagen, modo offline), vehículos, QR y face liveness
  (web). `android:allowBackup="true"` → la licencia offline y el usuario recordado son
  respaldables (adb/nube) fuera del sandbox; no se observó cifrado en reposo. Declara
  `android.permission.INSTALL_PACKAGES` (inefectivo en apps de tienda, señal de intención de
  auto-actualización fuera de Play).
- **Evidencia:** `AndroidManifest.xml:24` (`allowBackup="true"`), `AndroidManifest.xml:5`
  (`INSTALL_PACKAGES`); doc 08.

---

### Resumen de interceptación
| Dimensión | Resultado |
|---|---|
| HttpHandler | **AndroidMessageHandler** (default MAUI) → **MITM proxy+CA de sistema SÍ captura** |
| Cleartext | flag true sin NSC; API nativa HTTPS (riesgo acotado al WebView) |
| TLS | estándar, **sin bypass**, sin pinning (CONFIRMADO en binario) |
| Secretos | **ninguno** (CONFIRMADO en binario) |
| PII | licencia/vehículos/identidad; `allowBackup=true` sin cifrado en reposo |
