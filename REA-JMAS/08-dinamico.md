# Análisis dinámico — JMAS (barrido Frida 2026-12-01)

**Método:** instrumentación en runtime con Frida (emulador `rooted36`, frida-server 17.24.3), hook
genérico sobre `SSLContext.init`, `X509TrustManager.checkServerTrusted`, `HostnameVerifier`,
`OkHttpClient$Builder` y `Retrofit$Builder.baseUrl`. Observación pasiva, sin modificar la app.
Barrido consolidado en [`analisis/BARRIDO-DINAMICO-2026-12-01.md`](../analisis/BARRIDO-DINAMICO-2026-12-01.md).

---

## Hallazgo: segundo endpoint HTTP en claro (no visto en el estático)

El estático (doc `03-red-tls.md`) marcó a JMAS como **la app con mejor higiene del acervo**: un solo
`Retrofit` con `BASE_URL = https://jmaschih.gob.mx/jmas` (HTTPS al dominio oficial), **sin
cleartext**, **sin trust-all**. Correcto para lo que se decompiló.

**El barrido capturó, al arranque, la construcción de un segundo `Retrofit`:**

```
[mx.gob.jmasmovil] retrofit baseUrl: http://201.147.15.185:21001
[mx.gob.jmasmovil] SSLContext.init TM sistema: android.security.net.config.RootTrustManager
```

Es decir, además del backend HTTPS oficial, la app arma un cliente HTTP **en claro** (`http://`,
puerto `21001`) hacia una IP directa.

### Atribución a JMAS: ALTA

| Dato | Valor |
|------|-------|
| Dominio oficial JMAS | `jmaschih.gob.mx` → **`201.147.15.183`** |
| IP capturada en runtime | **`201.147.15.185`** (vecina, mismo `/24`) |
| Reverse DNS de .185 | `static.customer-201-147-15-185.uninet-ide.com.mx` (Uninet/Telmex Chihuahua) |

La IP del segundo endpoint es **contigua** a la del backend oficial, en el **mismo bloque de red
del mismo proveedor** (Telmex Chihuahua). Un SDK de terceros no usaría la IP vecina al backend
municipal de Chihuahua → el endpoint es **de JMAS**, no de una librería embebida.

### Por qué el estático no lo vio

El decompilado guardado en `REA-JMAS/decompiled/` es **parcial** — solo `networkmodule.java`, el
provider del `BASE_URL` oficial. Este segundo cliente vive en otra clase que no se extrajo. El
hallazgo **complementa** el estático, no lo invalida: había un segundo `Retrofit` que el extracto no
cubría.

### Nivel de evidencia (rigor)

- **CONFIRMADO:** la app **construye** un `Retrofit` a `http://201.147.15.185:21001` en runtime
  (hook sobre `Retrofit$Builder.baseUrl`, capturado al arranque).
- **A-CONFIRMAR:** que **envíe tráfico real** por ese canal. Se capturó la construcción del cliente,
  no un request en vuelo — para verlo haría falta disparar la funcionalidad que lo usa (posible
  gating por login, como el resto del acervo). No se fabrican credenciales.
- **A-CONFIRMAR:** qué datos viajan por `:21001` y el origen del `baseURL` (BuildConfig secundario,
  config remota, o string armado) — requiere decompilar la clase que lo construye.

## Postura TLS por defecto — confirmada en runtime

El `SSLContext.init` del arranque monta `android.security.net.config.RootTrustManager` (el
TrustManager **del sistema**, validación correcta). **No** se observó ningún `X509TrustManager`
de la app con `checkServerTrusted` vacío → consistente con el estático: JMAS **no** replica el
antipatrón trust-all del clúster A. (El segundo endpoint es HTTP en claro, un problema **distinto**
del trust-all: no hay TLS que desactivar porque no hay TLS.)

## Corrección al hallazgo positivo

`00-RESUMEN.md`, `07-hallazgos-seguridad.md` y `README.md` describen a JMAS como "sin cleartext".
Eso vale para el `Retrofit` principal, pero **en runtime la app abre un segundo canal HTTP en
claro** (`:21001`). JMAS deja de ser "100% limpia": mantiene el trust-all sano, pero tiene un
endpoint sin TLS que el estático parcial no capturó.
