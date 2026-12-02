// Barrido TLS trust-all — hook genérico Java. Observa, no modifica.
// Detecta: TrustManager con checkServerTrusted "vacío", HostnameVerifier->true,
// y SSLContext.init con TM custom. Emite líneas [HIT]/[INFO] con la clase portadora.
'use strict';

function post(tag, msg) { console.log('[' + tag + '] ' + msg); }

Java.perform(function () {
  // 1) SSLContext.init — revela qué TrustManagers monta la app
  try {
    var SSLContext = Java.use('javax.net.ssl.SSLContext');
    SSLContext.init.overload(
      '[Ljavax.net.ssl.KeyManager;', '[Ljavax.net.ssl.TrustManager;', 'java.security.SecureRandom'
    ).implementation = function (km, tm, sr) {
      try {
        if (tm) {
          for (var i = 0; i < tm.length; i++) {
            var cls = tm[i].$className;
            var sys = /^(com\.android|android\.security|android\.net|sun\.security|javax?\.|androidx\.|com\.google\.android\.gms)/.test(cls);
            if (!sys) {
              post('HIT', 'SSLContext.init TrustManager de app/3ro: ' + cls + '  <-- REVISAR trust-all');
            } else {
              post('INFO', 'SSLContext.init TM sistema: ' + cls);
            }
          }
        }
      } catch (e) {}
      return this.init(km, tm, sr);
    };
  } catch (e) { post('WARN', 'SSLContext hook: ' + e); }

  // 2) Cualquier X509TrustManager cuyo checkServerTrusted no lance => trust-all
  try {
    var X509TM = Java.use('javax.net.ssl.X509TrustManager');
    Java.enumerateLoadedClasses({
      onMatch: function (name) {
        if (/^(android|androidx|com\.android|javax?\.|sun\.|com\.google\.android\.gms|okhttp3\.internal)/.test(name)) return;
        if (!/trust|ssl|cert|okhttp|retrofit|service|network|http|api|unsafe|pin/i.test(name)) return;
        try {
          var k = Java.use(name);
          if (!k.class.getInterfaces) return;
          var ifaces = k.class.getInterfaces();
          for (var i = 0; i < ifaces.length; i++) {
            if (ifaces[i].getName() === 'javax.net.ssl.X509TrustManager') {
              post('HIT', 'implementa X509TrustManager: ' + name);
              // hookear su checkServerTrusted: si se ejecuta y NO lanza => trust-all en vivo
              try {
                k.checkServerTrusted.overloads.forEach(function (ov) {
                  ov.implementation = function () {
                    var threw = false, ret;
                    try { ret = ov.apply(this, arguments); }
                    catch (e) { threw = true; throw e; }
                    finally {
                      post(threw ? 'INFO' : 'TRUSTALL',
                        (threw ? 'checkServerTrusted LANZO (valida): ' : 'checkServerTrusted NO lanzo => TRUST-ALL EN VIVO: ') + name);
                    }
                    return ret;
                  };
                });
              } catch (e) {}
            }
          }
        } catch (e) {}
      },
      onComplete: function () {}
    });
  } catch (e) { post('WARN', 'enumerate X509TM: ' + e); }

  // 3) HostnameVerifier.verify que devuelve true incondicional (señal de bypass)
  try {
    var HV = Java.use('javax.net.ssl.HttpsURLConnection');
    HV.setDefaultHostnameVerifier.implementation = function (v) {
      post('HIT', 'setDefaultHostnameVerifier: ' + (v ? v.$className : 'null'));
      return this.setDefaultHostnameVerifier(v);
    };
  } catch (e) {}

  // 4) OkHttp builder — captura sslSocketFactory/hostnameVerifier custom + base URL
  try {
    var B = Java.use('okhttp3.OkHttpClient$Builder');
    B.hostnameVerifier.implementation = function (v) {
      post('HIT', 'okhttp hostnameVerifier custom: ' + (v ? v.$className : 'null'));
      return this.hostnameVerifier(v);
    };
  } catch (e) {}
  try {
    var R = Java.use('retrofit2.Retrofit$Builder');
    R.baseUrl.overload('java.lang.String').implementation = function (u) {
      post('INFO', 'retrofit baseUrl: ' + u);
      return this.baseUrl(u);
    };
  } catch (e) {}

  post('INFO', 'hooks montados');
});
