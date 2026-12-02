# 07 — Hallazgos .NET (pase 2026-12-01)

Pase estático de verificación centrado en **tipo de HttpHandler, postura TLS, endpoints,
secretos y PII**. No se ejecutó la app ni se tocó emulador.

> **Alcance / rigor.** Los ensamblados propios **SÍ están en disco** y se **re-verificaron byte a
> byte hoy**: `evidence/Cre.Comercializacion.Mobile.XForms.dll.bin` (compartido) y
> `...XForms.Android.dll.bin` (head Android), ambos PE válidos (magic `MZ`). Barrido de strings
> UTF-16/UTF-8. Los hallazgos van **CONFIRMADO** salvo el tipo de handler (default de framework,
> no instanciado) → **A-CONFIRMAR**.

## H-D1 — HttpHandler: default Xamarin clásico (AndroidClientHandler probable)
- **Nivel:** A-CONFIRMAR (default de framework; no hay handler explícito en los binarios).
- **Qué:** `RestService` usa `HttpClient` **sin instanciar handler**. Barrido de
  `AndroidClientHandler|AndroidMessageHandler|SocketsHttpHandler|HttpClientHandler|ServicePointManager`
  en ambos `.dll.bin` = **vacío**. En Xamarin.Forms clásico el default es **`AndroidClientHandler`**
  (stack Android, interceptable con CA de sistema), salvo override al handler managed;
  `libmono-btls-shared.so` presente deja abierta la ruta managed.
- **Implicación MITM:** probablemente interceptable con proxy + CA de sistema. No determinable con
  certeza desde el binario (la propiedad msbuild no vive en el PE).
- **Evidencia:** ambos `.dll.bin` (barrido de handlers = vacío; `RestService`, `get_BaseUrl`);
  doc 02 (`.so` Mono/BTLS).

## H-D2 — Tres BaseUrls HTTPS, con QA y dominio Azure crudo en build de producción
- **Nivel:** CONFIRMADO (re-verificado en binario) · **CWE-200** (fuga de info de entornos/infra).
- **Qué:** tres `BaseUrl` embebidas, todas HTTPS:
  - `https://api-gasoapp.cre.gob.mx/` — producción oficial
  - `https://api-gasoapp-qa.cre.gob.mx/` — **QA dejado en el build de producción**
  - `https://api-estacionservicio-327800.gasoapp.p.azurewebsites.net/` — **dominio Azure crudo**
    (hosting + identificador interno `327800` expuestos; rompe consistencia de dominio para pinning)
- **Impacto:** el QA en prod amplía superficie si es alcanzable; el dominio Azure crudo filtra
  infraestructura. HTTPS, así que no es vulnerabilidad de transporte en sí.
- **Evidencia:** `evidence/Cre.Comercializacion.Mobile.XForms.dll.bin` (tres literales
  `"BaseUrl": "https://..."`); doc 03.

## H-D3 — Postura TLS: la mejor del lote — sin bypass, cleartext denegado por default
- **Nivel:** CONFIRMADO (re-verificado en binario + manifest).
- **Qué:** barrido de `ServerCertificateCustomValidationCallback`,
  `DangerousAcceptAnyServerCertificateValidator`, `RemoteCertificateValidationCallback`,
  `getUnsafe` en ambos `.dll.bin` = **vacío** → validación estándar, sin trust-all. El manifest
  **no** declara `usesCleartextTraffic` y **no** referencia NSC → con `targetSdk 29` el cleartext
  queda **denegado por default** de plataforma. Los tres endpoints son HTTPS. Sin pinning (confianza
  en CAs del sistema).
- **Evidencia:** ambos `.dll.bin` (barrido bypass = vacío); `AndroidManifest.xml:17`
  (`<application>` sin `usesCleartextTraffic` ni `networkSecurityConfig`); doc 03.

## H-D4 — Secretos: ninguno, pese a usar Azure Storage
- **Nivel:** CONFIRMADO (re-verificado en binario).
- **Qué:** barrido de `AccountKey|SharedAccessSignature|sig=|apikey|api_key|ClientSecret|Bearer|DefaultEndpointsProtocol`
  en ambos `.dll.bin` = **vacío**, aunque la app depende de `Microsoft.WindowsAzure.Storage`. El
  SAS se emite en runtime desde el backend (`GetBlobStorage`), no hay llave de cuenta embebida
  (patrón correcto).
- **Evidencia:** ambos `.dll.bin` (barrido secretos/Azure = vacío); docs 03, 04.

## H-D5 — Subida de evidencia a Blob por deviceId+permisoId (IDOR a revisar en servidor)
- **Nivel:** A-CONFIRMAR (pregunta abierta; el SAS se resuelve en runtime) · **CWE-639** (IDOR,
  potencial).
- **Qué:** plantilla de config `UriContainerEvidencia?deviceId={0}&permisoId={1}` + dependencia
  `Microsoft.WindowsAzure.Storage`. Si el contenedor/SAS no acota por objeto y los `permisoId` son
  predecibles, podría exponerse evidencia (fotos) de terceros. **No confirmado:** depende del lado
  servidor; no hay llave embebida (positivo).
- **Evidencia:** `decompiled/config-endpoints.txt` (`"GetBlobStorage": "UriContainerEvidencia?..."`);
  doc 04.

## H-D6 — Build obsoleto (EOL)
- **Nivel:** CONFIRMADO · **CWE-1104** (uso de componentes sin mantenimiento).
- **Qué:** Xamarin.Forms clásico (EOL desde mayo 2024), DLLs de 2020-10-22, versión 2.2.1,
  `targetSdk 29`, `Microsoft.WindowsAzure.Storage` deprecada → vulnerabilidades no parcheadas del
  runtime/dependencias.
- **Evidencia:** doc 02; `evidence/*.dll.bin` (metadata de build).

---

### Resumen de interceptación
| Dimensión | Resultado |
|---|---|
| HttpHandler | Xamarin clásico default → AndroidClientHandler probable (A-CONF); MITM proxy+CA probable |
| Cleartext | **denegado por default** (sin flag, sin NSC, targetSdk 29) — CONFIRMADO |
| TLS | estándar, **sin bypass** (CONFIRMADO en binario), sin pinning |
| Secretos | **ninguno**, ni AccountKey/SAS de Azure (CONFIRMADO en binario) |
| PII | **baja** — fotos de queja sobre estación; posible IDOR de Blob (servidor) |
