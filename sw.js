// Service worker de Mi despensa
// - Primero intenta descargar de internet (así siempre ves la última versión);
//   solo si no hay conexión usa la copia guardada.
// - Seguridad: solo guarda y sirve archivos de la propia app (carpeta /despensa/) en su propia caché
//   «despensa-…»; nunca toca ni lee las cachés de otras apps de carlosmera10.github.io.
//   Las direcciones se guardan y se piden sin lo que va detrás de «?» (por ejemplo, el texto de una
//   lista compartida desde Keep), para que ese texto no quede en la caché ni se mande a GitHub.
// - Si cambias este archivo o cualquier archivo de la app, sube el número de CACHE.
const CACHE = "despensa-v3";
const FILES = ["./", "index.html", "estilos.css", "app.js", "lista.js", "tema.js", "app.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "atajos/compra.png", "atajos/super.png", "atajos/repaso.png", "atajos/pegar.png"];
const SCOPE = new URL(self.registration.scope).pathname; // p. ej. /despensa/

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith("despensa-") && k !== CACHE).map(k => caches.delete(k))
  )));
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Solo archivos propios: mismo origen y dentro de la carpeta de la app. Lo demás no se toca.
  if (url.origin !== location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (url.pathname.endsWith("/sw.js")) return;
  const limpia = url.origin + url.pathname;   // sin «?…» ni «#…»

  e.respondWith(
    fetch(url.search ? limpia : req, { cache: "no-store" })
      .then(res => {
        if (res.ok && res.type === "basic" && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(limpia, copy));
        }
        return res;
      })
      .catch(() => caches.open(CACHE).then(c =>
        c.match(limpia).then(r => r || (req.mode === "navigate" ? c.match("index.html") : undefined))
      ).then(r => r || Response.error()))
  );
});
