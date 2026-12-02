# APKs analizados: versiones

Los binarios se borraron el 2026-11-19 para liberar ~4.8 GB. Este registro dice qué versión se analizó.

- `apk-versiones.tsv`: un renglón por archivo (ruta original, package, versionName, versionCode, split, bytes, sha256).
- Los `config.*.apk` son splits: solo traen versionCode.
- Dos XAPK estaban truncados (descarga incompleta): conagua `smntiempo` y campeche `kooxcontigo`. Su versionName es heurístico.

## Volver a bajar una versión

    apkeep -a '<package>@<versionName>' -d apk-pure -o 'acknowledge_dangers=true,arch=arm64-v8a' descargas-apk/<carpeta>
    shasum -a 256 <archivo>   # comparar con la columna sha256

APKPure no siempre conserva versiones viejas. Si la versión ya no está, el sha256 sirve para confirmar si un archivo de otra fuente es el mismo binario.
