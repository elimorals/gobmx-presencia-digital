# 08 — Hallazgos .NET (pase 2026-12-01)

Pase estático de verificación centrado en **tipo de HttpHandler, postura TLS, endpoints,
secretos y PII**. No se ejecutó la app ni se tocó emulador.

> **Alcance / rigor.** El ensamblado propio (`DemoCFE.dll` / `DemoCFE.Android.dll`) **NO está en
> disco**: `.gitignore` excluye `*.dll` y `evidence/` de binarios. Lo presente y re-verificable
> hoy: `evidence/network_security_config.xml`, `evidence/own-dlls.txt`,
> `decompiled/endpoints-demoCFE.txt` y `AndroidManifest.xml`. Lo atado a esos archivos va
> **CONFIRMADO**; lo que depende de leer el IL/metadata del DLL va **A-CONFIRMAR** (pase previo,
> docs 02-07, no re-verificado hoy).

## H-D1 — HttpHandler: `HttpClientHandler` (tipo referenciado); binding real sin determinar
- **Nivel:** A-CONFIRMAR (binario ausente).
- **Qué:** la capa de red es `DemoCFE.Data.RestService` sobre `System.Net.Http.HttpClientHandler`
  (tipo literal citado en el pase previo). En Xamarin.Forms clásico, `HttpClientHandler` es un
  alias que el build resuelve vía `$(AndroidHttpClientHandlerType)`: el default moderno es
  **`AndroidClientHandler`** (stack Android, interceptable con CA de sistema), pero la presencia de
  `libmono-btls-shared.so` deja abierta la ruta del **handler managed** (motor BTLS propio).
- **Implicación MITM:** probablemente interceptable con proxy + CA de sistema (si es
  AndroidClientHandler); si fuera el managed, requeriría repackaging. **No determinable** desde los
  artefactos en disco — la propiedad msbuild no vive en estos archivos.
- **Evidencia:** `decompiled/endpoints-demoCFE.txt` (línea "Capa de red: ... HttpClientHandler /
  IHttpClientHandlerService"); doc 02 (`.so` Mono/BTLS).

## H-D2 — Endpoints HTTPS en dominios oficiales CFE
- **Nivel:** CONFIRMADO (archivo presente).
- **Qué:** API REST `https://enlacesec.cfe.mx/api/CFEService/` (+ `getdatosinicioproveedor/`);
  portal web `https://msc.cfe.mx/Aplicaciones/NCFE/Concursos/Proveedores/`. Ambos **HTTPS** en
  dominios oficiales `cfe.mx`. Sin endpoints `http://` propios fuera del NSC (H-D3).
- **Evidencia:** `decompiled/endpoints-demoCFE.txt`; doc 04.

## H-D3 — Cleartext a IPs internas RFC1918 de la CFE en build de producción
- **Nivel:** CONFIRMADO (archivo NSC presente) · **CWE-319** (cleartext) + **CWE-200** (fuga de
  info: topología interna).
- **Qué:** `network_security_config.xml` habilita `cleartextTrafficPermitted="true"` a dos IPs
  privadas **RFC1918**: `10.4.70.22` y `10.220.1.71` (segmentos de la red interna de la CFE
  embebidos en una app pública). A nivel app, `android:usesCleartextTraffic="true"`.
- **Impacto:** (a) fuga de topología/segmentos internos; (b) HTTP en claro habilitado hacia esas
  IPs. No alcanzables desde internet, pero es residuo de un entorno interno/desarrollo.
- **Evidencia:** `evidence/network_security_config.xml` (bloque `<domain-config
  cleartextTrafficPermitted="true">` con las dos IPs); `AndroidManifest.xml:13`
  (`usesCleartextTraffic="true"` + `networkSecurityConfig="@xml/network_security_config"`).

## H-D4 — Postura TLS: estándar, sin bypass, sin pinning
- **Nivel:** A-CONFIRMAR (binario ausente; afirmación del pase previo).
- **Qué:** el pase previo barrió `DemoCFE.dll` y no halló `ServerCertificateCustomValidationCallback`,
  `DangerousAcceptAnyServerCertificateValidator`, `RemoteCertificateValidationCallback` trust-all
  ni manipulación de `ServicePointManager` → validación estándar contra CAs del sistema (postura
  correcta, opuesta a ProcurApp/EDOMEX). Sin pinning. **No pude re-barrer el DLL hoy** (ausente).
- **Evidencia:** doc 05 (pase previo).

## H-D5 — Secretos: ninguno embebido
- **Nivel:** A-CONFIRMAR (binario ausente; afirmación del pase previo).
- **Qué:** el pase previo no halló API keys, `ClientSecret` ni connection strings en los literales
  del ensamblado propio. No re-verificado hoy.
- **Evidencia:** doc 04, doc 07 (P2).

## H-D6 — PII baja (B2G) + allowBackup=true + codebase "DemoCFE"
- **Nivel:** CONFIRMADO (manifest).
- **Qué:** app B2G de proveedores (datos empresariales/fiscales, concursos); **sin PII de
  ciudadanos, sin pagos con tarjeta, permisos mínimos** (red + almacenamiento). `allowBackup="true"`
  → datos de sesión/token respaldables. Higiene: el ensamblado propio se llama `DemoCFE` /
  `DemoCFE.Android` (proyecto "Demo" publicado como app oficial).
- **Evidencia:** `AndroidManifest.xml:13` (`allowBackup="true"`); `evidence/own-dlls.txt`
  (`DemoCFE.dll`, `DemoCFE.Android.dll`); docs 02, 07.

---

### Resumen de interceptación
| Dimensión | Resultado |
|---|---|
| HttpHandler | `HttpClientHandler`→AndroidClientHandler probable (A-CONF); binding no determinable en disco |
| Cleartext | **solo 2 IPs internas RFC1918** en NSC (CONFIRMADO) + flag global true |
| TLS | estándar, sin bypass, sin pinning (A-CONF, no re-verificado hoy) |
| Secretos | ninguno (A-CONF) |
| PII | **baja** — B2G proveedores, sin PII ciudadana |
