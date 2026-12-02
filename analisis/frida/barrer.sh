#!/bin/bash
# Barrido TLS serial sobre todas las apps no-sistema instaladas en el emulador.
# Uso: bash barrer.sh [pkg1 pkg2 ...]   (sin args = todas las -3)
HOOK=/private/tmp/claude-501/-Users-elias-Downloads-gob-mx-reverse-engineering/8d9e7a61-be39-44c0-afe2-542ae112d1c7/scratchpad/tls-barrido.js
LOGDIR=/private/tmp/claude-501/-Users-elias-Downloads-gob-mx-reverse-engineering/8d9e7a61-be39-44c0-afe2-542ae112d1c7/scratchpad/hits
mkdir -p "$LOGDIR"
adb root >/dev/null 2>&1
# frida-server vivo
adb shell "pgrep frida-server >/dev/null || (/data/local/tmp/frida-server -D &)" 2>/dev/null
sleep 1

PKGS="$*"
[ -z "$PKGS" ] && PKGS=$(adb shell pm list packages -3 2>/dev/null | sed 's/package://' | tr -d '\r')

SUMMARY="$LOGDIR/RESUMEN.tsv"
printf "package\tarranca\ttrust_all_vivo\thits\tendpoints\tTMs_app3ro\n" > "$SUMMARY"

for pkg in $PKGS; do
  adb shell am force-stop "$pkg" 2>/dev/null
  log="$LOGDIR/$pkg.log"
  ( sleep 12; echo "exit" ) | timeout 20 frida -U -f "$pkg" -l "$HOOK" > "$log" 2>&1
  if grep -q "hooks montados" "$log"; then arr="si"; else arr="NO(muere/anti-tamper)"; fi
  tall=$(grep -c "TRUST-ALL EN VIVO" "$log" 2>/dev/null)
  hits=$(grep -c "REVISAR trust-all\|hostnameVerifier custom\|setDefaultHostnameVerifier" "$log" 2>/dev/null)
  eps=$(grep -oE "retrofit baseUrl: .*" "$log" 2>/dev/null | sed 's/retrofit baseUrl: //' | sort -u | tr '\n' ' ')
  tms=$(grep "implementa X509TrustManager: " "$log" 2>/dev/null | sed 's/.*X509TrustManager: //' | sort -u | tr '\n' ';')
  printf "%s\t%s\t%s\t%s\t%s\t%s\n" "$pkg" "$arr" "$tall" "$hits" "$eps" "$tms" >> "$SUMMARY"
  echo ">> $pkg  arranca=$arr  trust_all_vivo=$tall  endpoints=[$eps]"
done
echo "=== RESUMEN ==="; column -t -s$'\t' "$SUMMARY"
