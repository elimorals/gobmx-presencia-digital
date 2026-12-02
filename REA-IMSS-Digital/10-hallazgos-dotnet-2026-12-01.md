# 10 — Hallazgos .NET (pase 2026-12-01)

Pase estático de verificación centrado en **tipo de HttpHandler, postura TLS, endpoints,
secretos y PII**. No se ejecutó la app ni se tocó emulador.

> **Alcance / rigor.** El ensamblado propio (`IMSSDigital.dll`) y el `assemblies.blob` **NO
> están en disco** en este repo: `.gitignore` excluye `*.dll`, `*.blob` y `evidence/`. Lo único
> presente y re-verificable hoy es `decompiled/endpoints.txt` y `AndroidManifest.xml`. Por eso,
> todo lo que dependa de leer el IL/metadata del binario va marcado **A-CONFIRMAR** (proviene del
> pase previo, docs 02-09, no re-verificado contra el binario hoy). Lo atado a archivos presentes
> va **CONFIRMADO**.

## H-D1 — Tipo de HttpHandler: stack managed .NET/Mono probable (NO AndroidClientHandler)
- **Nivel:** A-CONFIRMAR (binario ausente; inferido de comportamiento dinámico del pase previo).
- **Qué:** la app es Xamarin.Forms clásico (Mono). No se puede leer el tipo literal de handler
  porque el DLL no está en disco. La señal disponible (doc 03): en una prueba dinámica el
  `HttpClient` **no respetó el proxy global de Android** y no se logró MITM con proxy+CA.
- **Por qué importa:** `AndroidClientHandler` SÍ honra el proxy y el CA store del sistema; que
  NO los honre apunta al **handler managed** (equivalente en efecto a `SocketsHttpHandler`: usa
  `libmono-btls`, su propio motor TLS, ignora el proxy del sistema).
- **Implicación MITM:** **el proxy + CA de sistema NO lo captura.** Requiere repackaging del APK
  o inyectar la CA en el almacén de confianza managed. Es el caso más difícil de interceptar de
  las cuatro apps.
- **Evidencia:** doc 03 (nota de verificación dinámica); `AndroidManifest.xml` (pila Xamarin).
- **Límite:** es inferencia de comportamiento, no lectura del tipo. Confirmable con ILSpy sobre
  `IMSSDigital.dll` extraído del blob.

## H-D2 — Login y servicios de datos por HTTP en claro
- **Nivel:** CONFIRMADO (rutas en archivo presente) · **CWE-319** (Cleartext Transmission).
- **Qué:** endpoints `http://` sin TLS, incluyendo autenticación y datos de pensionados (RJP):
  - `http://siap.imss.gob.mx/ServiciosWebIMSSDigital/api/auth/login` (login)
  - `http://siap.imss.gob.mx/.../api/rjp/personal/Consultar`
  - `http://siap.imss.gob.mx/.../api/rjp/supervivencia`
  - `http://chktback.imss.gob.mx/api-login/mschkt-login/v1/login`
  - `http://tspi.imss.gob.mx/maternidad-web-movil/incapacidad/registro`
- **Impacto:** el token de sesión emitido por el login HTTP autoriza los microservicios de salud
  (expediente, laboratorio, VPH, violencia familiar) que sí van por HTTPS → capturar el token en
  Wi-Fi pública compromete toda la cadena.
- **Evidencia:** `decompiled/endpoints.txt` (líneas `http://siap.imss.gob.mx/...`,
  `http://chktback...`, `http://tspi...`).

## H-D3 — Cleartext global sin Network Security Config
- **Nivel:** CONFIRMADO · **CWE-319**.
- **Qué:** `android:usesCleartextTraffic="true"` a nivel aplicación, **sin** `networkSecurityConfig`
  → cualquier dominio puede ir por HTTP.
- **Evidencia:** `AndroidManifest.xml:49` (`<application ... android:usesCleartextTraffic="true">`);
  doc 01 (ausencia de NSC).

## H-D4 — IP pública hardcodeada y entornos QA/preprod en build de producción
- **Nivel:** CONFIRMADO (rutas en archivo presente).
- **Qué:** `https://201.149.45.42/Chat_Yo_Decido/` (chat referenciado por IP directa);
  `cds-qa.apps.ocp.imss.gob.mx`, `mscmov-version-cmov-qa.apps.qaocp.imss.gob.mx` (QA) y
  `facetec-preprod.firmaautografa.com` (liveness en preproducción) embebidos en el release.
- **Impacto:** fragiliza pinning/rotación; amplía superficie hacia entornos menos endurecidos.
- **Evidencia:** `decompiled/endpoints.txt`.

## H-D5 — Postura TLS: sin pinning; bypass trust-all no re-verificado
- **Nivel:** A-CONFIRMAR (binario ausente).
- **Qué:** no consta certificate pinning ni callback trust-all en el pase previo, pero no pude
  re-barrer el DLL hoy (ausente). El riesgo dominante no es un bypass sino el transporte en claro
  (H-D2/H-D3).
- **Evidencia:** docs 06/08 (pase previo).

## H-D6 — Secretos: no se hallaron API keys junto a endpoints
- **Nivel:** A-CONFIRMAR (binario ausente; afirmación del pase previo).
- **Qué:** solo rutas en los literales; la autorización se resuelve en runtime con OAuth2/OTP
  (`bmt.imss.gob.mx/.../oauth/token`, `msotp-registro/.../sms`). No pude re-verificar hoy.
- **Evidencia:** doc 03, doc 06; `decompiled/endpoints.txt` (rutas oauth/otp).

## H-D7 — KYC / biometría a terceros, parte fuera de México
- **Nivel:** A-CONFIRMAR (conteos de refs del blob, binario ausente) · **CWE-359** (exposición de
  información privada).
- **Qué:** tres proveedores KYC — **Mati/MetaMap** (orquestador), **FaceTec** liveness (vía
  integrador `firmaautografa.com`), **Acuant** documentos INE/pasaporte en **infraestructura EU**
  (`eu.acas.acuant.net`, `eu.ozone.acuant.net`, `eu.assureid.acuant.net`, `eu.passlive.acuant.net`).
  Lee INE (OCR), pasaporte (chip NFC), CURP, rostro, voz.
- **Impacto:** datos biométricos y documentos de identidad de derechohabientes salen del país
  hacia proveedores privados — privacidad/soberanía de datos a auditar contra el aviso
  (`API-App-IMSS-Digital.pdf`).
- **Evidencia:** doc 04 (hosts `eu.*.acuant.net`, `facetec-preprod.firmaautografa.com`);
  `decompiled/endpoints.txt`.

## H-D8 — Datos de salud altamente sensibles bajo una sola sesión móvil
- **Nivel:** CONFIRMADO (rutas en archivo presente) · **CWE-319** (en cadena con H-D2).
- **Qué:** la app concentra expediente clínico (`cds.imss.gob.mx/mscds-notas`, `/mscds-resultados`
  laboratorio), VPH (`msvph-consulta/...`), **detección de violencia familiar**
  (`vfam.imss.gob.mx/msv-cuestionario`, `msv-evaluacion-directorio`), incapacidades y
  pensión/supervivencia. Su tráfico es HTTPS, pero depende del token que H-D2 puede emitir por HTTP.
- **Evidencia:** `decompiled/endpoints.txt` (hosts `cds`, `vfam`, `msvfam-*`, `msvph-*`).

---

### Resumen de interceptación
| Dimensión | Resultado |
|---|---|
| HttpHandler | managed/Mono probable → **MITM proxy+CA de sistema NO lo captura** (A-CONF) |
| Cleartext | **global, sin NSC** (CONFIRMADO) — login y RJP por HTTP |
| TLS | sin pinning; bypass no re-verificado (A-CONF) |
| Secretos | ninguno junto a endpoints (A-CONF) |
| PII | la más sensible del lote: salud + violencia familiar + biometría a EU |
