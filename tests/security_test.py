"""Prueba de seguridad y de uso normal de la app Mi despensa.

Se ejecuta sola en GitHub Actions (.github/workflows/seguridad.yml) y también a mano:

    pip install playwright && python -m playwright install chromium
    python tests/security_test.py
    (con un Chrome ya instalado: CHROME_PATH=/ruta/a/chrome python tests/security_test.py)

Qué comprueba:
  * Estática: CSP, sin scripts ni estilos en línea, sin eval, ids y colores siempre escapados,
    sin leer claves de otras apps, service worker con caché propia, enlaces externos con noopener,
    y que no hay tokens ni contraseñas en el repositorio ni en su historial.
  * En el navegador, con un token de Habitica FALSO (Hábitos) y una contraseña FALSA de Vacaciones
    guardados como lo harían esas apps: la app no los lee, no los muestra y no los envía.
    Uso normal (marcar, lista de la compra, buscar, repaso, súper, pegar lista, copia de seguridad),
    XSS con copias, textos pegados, listas compartidas y URL maliciosas, almacenamiento manipulado,
    no funciona dentro de un iframe de otra web, service worker y uso sin conexión.
Sale con código 1 si algo falla.
"""
import contextlib, functools, http.server, json, os, re, shutil, socket, subprocess, sys, tempfile, threading
from urllib.parse import urlparse, unquote

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HAB_TOKEN = "HABITICA-FAKE-TOKEN-7f3a9c21"                         # token de Habitica de la app Hábitos (falso)
VAC_PASS = "VAC-FAKE-PASS-9x8y7z"                                     # contraseña de cifrado de Vacaciones (falsa)
VAC_TOKEN = "github_pat_FAKEVACACIONES111111111111111111111111"      # token de GitHub de Vacaciones (falso)
SECRETS_OF_OTHERS = [HAB_TOKEN, VAC_PASS, VAC_TOKEN]
OWN_LS = {"despensa_v1", "despensa_ui"}
SHARED_SECRET_TEXT = "LISTA-PRIVADA-COMPARTIDA-123"

failures = []
def check(cond, msg):
    print(("  OK   " if cond else "  FALLO ") + msg)
    if not cond:
        failures.append(msg)

# ---------------------------------------------------------------- estática
def static_checks():
    print("\n[1] Revisión estática")
    read = lambda f: open(os.path.join(REPO, f), encoding="utf-8").read()
    html, app, tema, lista, sw, man = (read(f) for f in ("index.html", "app.js", "tema.js", "lista.js", "sw.js", "app.webmanifest"))
    m = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)"', html)
    check(bool(m), "index.html tiene CSP en <meta>")
    csp = m.group(1) if m else ""
    check("script-src 'self'" in csp and "unsafe-inline" not in csp and "unsafe-eval" not in csp, "CSP: solo scripts propios, sin unsafe-inline/unsafe-eval")
    check("default-src 'none'" in csp and "object-src 'none'" in csp and "base-uri 'none'" in csp and "frame-src 'none'" in csp, "CSP: default-src, object-src, base-uri y frame-src en 'none'")
    check(not re.search(r"https?:|\*|data:|blob:", csp), "CSP: ningún dominio externo, comodín, data: ni blob:")
    check(html.find("Content-Security-Policy") < html.find("<script"), "la CSP va antes que cualquier script")
    scripts = re.findall(r"<script([^>]*)>(.*?)</script>", html, re.S)
    check(scripts and all('src="' in a and not body.strip() for a, body in scripts), "index.html sin scripts en línea")
    check(html.find('src="tema.js"') < html.find("<link rel=\"stylesheet\""), "tema.js (protección contra marcos) se carga antes que nada")
    check(not re.search(r'(src|href)="(https?:)?//', html), "index.html no carga nada de otras webs (CDN, fuentes…)")
    check("<style" not in html and " style=" not in html and re.search(r"\son\w+=", html) is None, "index.html sin estilos ni manejadores en línea")
    check(not re.search(r"https?://", man), "el manifiesto no apunta a otras webs")
    check(not re.search(r"@import|url\(\s*['\"]?(https?:)?//", read("estilos.css")), "estilos.css no carga tipografías ni imágenes de otras webs")
    for name, code in (("app.js", app), ("tema.js", tema), ("lista.js", lista)):
        check(not re.search(r"\.outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setTimeout\(\s*['\"`]", code), f"{name}: sin eval, document.write ni outerHTML")
        check(not re.search(r"localStorage\.key\(|localStorage\.length|Object\.(keys|entries|values)\(localStorage\)|localStorage\[|indexedDB|caches\.", code), f"{name}: no recorre el almacenamiento ni abre IndexedDB/cachés")
        check(not re.search(r"habit|vacacion|revisor|maleta|recetario|valley|unificador|nivel_|analizador", code, re.I), f"{name}: no menciona claves de otras apps")
        ext = set(re.findall(r"https?://[a-z0-9.-]+", code))
        check(ext <= {"https://wa.me", "https://gemini.google.com"}, f"{name}: dominios usados {sorted(ext)}")
    keys = set(re.findall(r'const CLAVE(?:_UI)? = "([^"]+)"', app)) | set(re.findall(r"localStorage\.getItem\('([^']+)'", tema))
    check(keys == OWN_LS, f"solo usa sus claves de localStorage {sorted(keys)}")
    check(not re.search(r"localStorage\.(getItem|setItem|removeItem)\(\s*(?!CLAVE\b|CLAVE_UI\b)[^)]", app), "app.js: localStorage solo con sus constantes CLAVE y CLAVE_UI")
    # XSS: en las plantillas HTML los identificadores y colores van siempre escapados, y no hay estilos/manejadores en línea
    raw = re.findall(r"\$\{\s*[\w?.\[\]]*\b(?:id|color)\s*(?:\|\|[^}]*)?\}", app)
    check(not raw, "app.js: ids y colores siempre pasan por esc() en el HTML" + (f" {raw[:3]}" if raw else ""))
    check(' style="' not in app and not re.search(r"<[a-z][^>`]*\son[a-z]+=", app), "app.js: sin estilos ni manejadores (onclick=…) en el HTML generado")
    check("limpiarDatos(JSON.parse(await file.text()))" in app and "limpiarDatos(JSON.parse(localStorage.getItem(CLAVE)))" in app, "app.js: copias y datos guardados se limpian antes de usarse")
    opens = re.findall(r"window\.open\(([^;]+)\);", app)
    check(opens and all("noopener" in o for o in opens), "app.js: las ventanas externas se abren con noopener")
    check(re.search(r'const CACHE = "despensa-v\d+"', sw) is not None, "sw.js: caché con nombre propio despensa-vN")
    check("caches.match(" not in sw and 'k.startsWith("despensa-")' in sw, "sw.js: no lee ni borra cachés de otras apps")
    check("url.pathname.startsWith(SCOPE)" in sw and "url.origin !== location.origin" in sw, "sw.js: solo intercepta archivos de su carpeta")
    # secretos en archivos y en el historial de git
    pat = re.compile(r"(github_pat_[A-Za-z0-9_]{60,}|ghp_[A-Za-z0-9]{36}|gho_[A-Za-z0-9]{36}|-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|xox[abp]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{32,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})")
    found = []
    for root, dirs, files in os.walk(REPO):
        dirs[:] = [d for d in dirs if d not in (".git", "node_modules", "__pycache__")]
        for f in files:
            if f.endswith(".png"):
                continue
            p = os.path.join(root, f)
            try:
                txt = open(p, encoding="utf-8", errors="ignore").read()
            except OSError:
                continue
            found += [f"{os.path.relpath(p, REPO)}: {x[:12]}…" for x in pat.findall(txt)]
    check(not found, "sin tokens ni claves en los archivos" + (f" {found}" if found else ""))
    if os.path.isdir(os.path.join(REPO, ".git")):
        log = subprocess.run(["git", "-C", REPO, "log", "-p", "--all"], capture_output=True, text=True, errors="ignore").stdout
        hist = [x for x in pat.findall(log) if x not in found]
        check(not hist, "sin tokens ni claves en el historial de git" + (f" ({len(hist)} encontrados: NO reescribas el historial, revoca el token)" if hist else ""))

# ---------------------------------------------------------------- servidor local
def free_port():
    with contextlib.closing(socket.socket()) as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

SERVED = []   # rutas pedidas al servidor (para ver qué llega a «GitHub Pages»)
class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        SERVED.append(self.path)
        return super().do_GET()

def serve(root):
    port = free_port()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(QuietHandler, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port

INSTRUMENT = r"""
(() => {
  const L = window.__secLog = {reads: [], writes: [], enum: 0, idb: [], cache: [], csp: []};
  const P = Storage.prototype;
  const gi = P.getItem, si = P.setItem, ri = P.removeItem, ki = P.key;
  P.getItem = function (k) { L.reads.push(String(k)); return gi.call(this, k); };
  P.setItem = function (k, v) { L.writes.push(String(k)); return si.call(this, k, v); };
  P.removeItem = function (k) { L.writes.push(String(k)); return ri.call(this, k); };
  P.key = function (i) { L.enum++; return ki.call(this, i); };
  const len = Object.getOwnPropertyDescriptor(P, 'length');
  Object.defineProperty(P, 'length', {configurable: true, get() { L.enum++; return len.get.call(this); }});
  // lectura por propiedad (localStorage.habitos_v1_hab / localStorage['…']) y Object.keys(localStorage)
  try {
    const real = window.localStorage;
    const prox = new Proxy(real, {
      get(t, k) { const v = Reflect.get(t, k, t); if (typeof v === 'function') return v.bind(t);
                  if (typeof k === 'string' && !(k in Storage.prototype)) L.reads.push(k); return v; },
      ownKeys(t) { L.enum++; return Reflect.ownKeys(t); },
      has(t, k) { if (typeof k === 'string') L.reads.push(k); return Reflect.has(t, k); }
    });
    Object.defineProperty(window, 'localStorage', {configurable: true, get() { return prox; }});
  } catch (e) {}
  const op = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, ...a) { L.idb.push(String(n)); return op.call(this, n, ...a); };
  if (IDBFactory.prototype.databases) { const d = IDBFactory.prototype.databases; IDBFactory.prototype.databases = function () { L.enum++; return d.call(this); }; }
  if (window.CacheStorage) {
    const co = CacheStorage.prototype.open; CacheStorage.prototype.open = function (n) { L.cache.push(String(n)); return co.call(this, n); };
    const ck = CacheStorage.prototype.keys; CacheStorage.prototype.keys = function () { L.enum++; return ck.call(this); };
    const cm = CacheStorage.prototype.match; CacheStorage.prototype.match = function (...a) { L.cache.push('*todas*'); return cm.apply(this, a); };
  }
  document.addEventListener('securitypolicyviolation', e => L.csp.push(e.violatedDirective + ' ' + e.blockedURI));
})();
"""

def plant_foreign_secrets(page, base):
    """Simula las otras apps del dominio: deja sus secretos (falsos) en localStorage, IndexedDB y caché."""
    page.goto(base + "/plant.html")
    page.evaluate("""([hab, pass, tok]) => new Promise(res => {
        localStorage.setItem('habitos_v1_hab', JSON.stringify({userId: 'u-1', apiToken: hab}));
        localStorage.setItem('vacaciones_v1_sync', JSON.stringify({token: tok, pass: pass, gistId: 'abcdef0123456789abcd'}));
        localStorage.setItem('vacaciones_v1', JSON.stringify({entries: [], pass: pass}));
        const r = indexedDB.open('vacaciones_v1_sec', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({pass: pass, token: tok}, 'sync');
          tx.oncomplete = () => { r.result.close(); caches.open('habitos-v9').then(c => c.put('/habitos/secreto.json', new Response(hab))).then(res); }; };
    })""", [HAB_TOKEN, VAC_PASS, VAC_TOKEN])

def assert_own_access(page, label):
    log = page.evaluate("window.__secLog")
    bad = sorted({k for k in log["reads"] + log["writes"] if k not in OWN_LS})
    check(not bad, f"{label}: solo lee/escribe sus claves de localStorage" + (f" (tocó {bad})" if bad else ""))
    check(log["enum"] == 0, f"{label}: no recorre el almacenamiento (claves, bases, cachés)")
    check(not log["idb"], f"{label}: no abre ninguna base IndexedDB {sorted(set(log['idb']))}")
    check(all(c.startswith("despensa-") for c in log["cache"]), f"{label}: no abre cachés ajenas {sorted(set(log['cache']))}")
    check(not log["csp"], f"{label}: sin violaciones de CSP {log['csp'][:3]}")

def no_secrets_visible(page, label):
    txt = page.evaluate("document.documentElement.outerHTML + ' ' + (document.querySelector('#hoja') ? document.querySelector('#hoja').innerHTML : '')")
    check(not any(s in txt for s in SECRETS_OF_OTHERS), f"{label}: ningún secreto de otras apps aparece en pantalla")

def new_context(browser, sw="block", requests=None):
    ctx = browser.new_context(service_workers=sw, accept_downloads=True)
    ctx.add_init_script(INSTRUMENT)
    def route(r, req):
        host = urlparse(req.url).hostname
        if host in ("127.0.0.1", "localhost"):
            return r.continue_()
        if requests is not None:   # cualquier dominio externo: se registra y se bloquea
            requests.append({"url": req.url, "headers": dict(req.headers), "body": req.post_data or ""})
        return r.abort()
    ctx.route("**/*", route)
    return ctx

def hoja(page):
    return page.locator("#hoja[open]")

# ---------------------------------------------------------------- pruebas en navegador
def browser_checks():
    tmp = tempfile.mkdtemp()
    os.symlink(REPO, os.path.join(tmp, "despensa"))
    open(os.path.join(tmp, "plant.html"), "w").write("<!doctype html><title>otra app</title>")
    srv, port = serve(tmp)
    base, app = f"http://localhost:{port}", f"http://localhost:{port}/despensa/"
    open(os.path.join(tmp, "evil.html"), "w").write(f'<!doctype html><title>web ajena</title><iframe id="f" src="{app}" width="800" height="600"></iframe>')
    reqs = []
    exe = os.environ.get("CHROME_PATH")
    with sync_playwright() as p:
        args = ["--disable-background-networking", "--disable-component-update", "--no-first-run"]
        browser = p.chromium.launch(executable_path=exe, args=args) if exe else p.chromium.launch(args=args)

        print("\n[2] Uso normal, con el token de Habitica y la contraseña de Vacaciones (falsos) en el navegador")
        ctx = new_context(browser, requests=reqs); page = ctx.new_page()
        errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
        plant_foreign_secrets(page, base)
        page.goto(app); page.wait_for_selector(".tile[data-a=abrir]")
        check(page.evaluate("getComputedStyle(document.querySelector('.tile')).getPropertyValue('--c').trim().startsWith('#')"), "los colores de las categorías se aplican con la CSP estricta")
        # entrar en una categoría y marcar un producto
        page.click(".tile[data-a=abrir] >> nth=0"); page.wait_for_selector(".item[data-a=item]")
        n0 = page.evaluate("datos.productos.filter(p=>p.tengo).length")
        page.click(".item[data-a=item] >> nth=0"); page.wait_for_timeout(150)
        check(page.evaluate("datos.productos.filter(p=>p.tengo).length") == n0 + 1, "marcar un producto lo pone como «lo tengo»")
        check(page.evaluate("JSON.parse(localStorage.getItem('despensa_v1')).productos.filter(p=>p.tengo).length") == n0 + 1, "se guarda en el móvil")
        page.click("[data-a=volver]"); page.wait_for_selector(".tile[data-a=abrir]")
        # lista de la compra + «otras cosas»
        page.click("#top [data-a=compra]"); page.wait_for_selector("#hoja[open] .compra-lista")
        page.fill("#hoja input[name=extra]", "2 kg de Papel de horno"); page.click("#hoja [data-add-extra]"); page.wait_for_timeout(100)
        check(page.evaluate("datos.extras.some(x=>x.nombre==='Papel de horno' && x.cantidad==='2 kg')"), "se añade algo «solo para esta compra»")
        page.click("#hoja .ver-texto summary"); page.wait_for_timeout(100)
        check("Papel de horno" in page.inner_text("#hoja [data-texto]"), "el texto de la lista incluye lo añadido")
        with page.expect_popup() as pop:
            page.click("#hoja [data-x=whatsapp]")
        wa = pop.value
        wa_url = next((r["url"] for r in reversed(reqs) if urlparse(r["url"]).hostname == "wa.me"), wa.url)
        check(urlparse(wa_url).hostname == "wa.me" and "Papel de horno" in unquote(wa_url), "WhatsApp recibe la lista de la compra")
        check(wa.evaluate("window.opener === null"), "WhatsApp no puede tocar la app (noopener)")
        check(not any(s in unquote(wa_url) for s in SECRETS_OF_OTHERS), "a WhatsApp no se manda ningún secreto")
        wa.close()
        page.click("#hoja [data-cerrar]")
        # buscador
        page.fill("#buscar", "leche"); page.wait_for_timeout(100)
        check(page.locator(".item[data-a=bItem]").count() >= 1, "el buscador encuentra productos")
        page.click("[data-a=limpiar]")
        # repaso rápido
        page.click("[data-a=accion][data-x=repaso]"); page.wait_for_timeout(150)
        if hoja(page).count():
            page.click("#hoja [data-r=pend]")
        page.wait_for_selector(".rp-b.si"); page.click(".rp-b.si"); page.wait_for_timeout(300); page.click(".rp-b.no"); page.wait_for_timeout(300)
        check(page.evaluate("rp && rp.hist.length === 2"), "el repaso rápido funciona")
        page.click("[data-r=salir]"); page.wait_for_timeout(150)
        # en el súper
        page.click("[data-a=accion][data-x=super]"); page.wait_for_selector(".sp-fila")
        page.click(".sp-fila >> nth=0"); page.wait_for_timeout(350)
        page.click("[data-s=terminar]"); page.click("#hoja [data-ok]"); page.wait_for_timeout(300)
        check(page.evaluate("document.querySelector('#pantalla').hidden"), "el modo «en el súper» termina la compra")
        # pegar una lista
        page.click("[data-a=accion][data-x=pegar]"); page.wait_for_selector("#hoja textarea[name=texto]")
        page.fill("#hoja textarea[name=texto]", "☐ 6 huevos\n☑ Café\n☐ Cosa rara inventada")
        page.click("#hoja [data-analizar]"); page.wait_for_selector("#hoja [data-aplicar]"); page.click("#hoja [data-aplicar]"); page.wait_for_timeout(150)
        check(page.evaluate("(()=>{const h=datos.productos.find(p=>p.nombre==='Huevos'), c=datos.productos.find(p=>p.nombre==='Café'); return h && !h.tengo && h.cantidad==='6' && c && c.tengo && datos.extras.some(x=>x.nombre==='Cosa rara inventada');})()"), "pegar una lista marca lo que falta, lo comprado y «otras cosas»")
        # copia de seguridad: guardar y volver a cargar
        page.click("#top [data-a=menu]"); page.click("#hoja [data-m=ajustes]")
        with page.expect_download() as dl:
            page.click("#hoja [data-copia=guardar]")
        copia_path = dl.value.path(); copia_txt = open(copia_path, encoding="utf-8").read()
        check(not any(s in copia_txt for s in SECRETS_OF_OTHERS), "la copia exportada no contiene secretos de otras apps")
        check(set(json.loads(copia_txt)) == {"version", "productos", "categorias", "extras"}, "la copia solo contiene los datos de la despensa")
        antes = page.evaluate("JSON.stringify({p: datos.productos.map(p=>[p.id,p.nombre,p.tengo,p.cantidad]), c: datos.categorias.map(c=>[c.id,c.nombre,c.color,c.items.length]), e: datos.extras.map(x=>x.nombre)})")
        page.evaluate("datos = desdeOriginal(); guardar(); pintar()")
        page.set_input_files("#fileImport", copia_path); page.wait_for_selector("#hoja[open] [data-ok]"); page.click("#hoja [data-ok]"); page.wait_for_timeout(150)
        despues = page.evaluate("JSON.stringify({p: datos.productos.map(p=>[p.id,p.nombre,p.tengo,p.cantidad]), c: datos.categorias.map(c=>[c.id,c.nombre,c.color,c.items.length]), e: datos.extras.map(x=>x.nombre)})")
        check(antes == despues, "una copia propia se vuelve a cargar sin perder nada")
        # modo edición y editor de producto
        page.click("#top [data-a=editar]"); page.click(".tile[data-a=abrir] >> nth=0"); page.wait_for_selector("#hoja[open] input[name=nombre]"); page.click("#hoja [data-x]" if page.locator("#hoja [data-x]").count() else "#hoja button.pri")
        page.click("#top [data-a=editar]")
        no_secrets_visible(page, "uso normal")
        check(not errors, f"sin errores de JavaScript {errors[:2]}")
        assert_own_access(page, "uso normal")
        ctx.close()

        print("\n[3] XSS: copia de seguridad, listas pegadas o compartidas y URL maliciosas")
        ctx5 = new_context(browser, requests=reqs); p5 = ctx5.new_page(); err5 = []; p5.on("pageerror", lambda e: err5.append(str(e)))
        plant_foreign_secrets(p5, base)
        p5.goto(app + "#%22%3E%3Cimg%20src%3Dx%20onerror%3Dwindow.__pwned%3D1%3E"); p5.wait_for_selector(".tile[data-a=abrir]")
        evil = '<img src=x onerror="window.__pwned=2">'
        backup = {"version": 1, "__proto__": {"polluted": 1},
                  "productos": [
                      {"id": "p1", "nombre": evil, "icono": "<svg onload=window.__pwned=3>", "nota": "<script>window.__pwned=4</script>", "cantidad": "<b onmouseover=x>2</b>", "tengo": False},
                      {"id": "\"><img src=x onerror=window.__pwned=5>", "nombre": "Leche", "icono": "🥛", "tengo": "sí"},
                      {"id": "p3", "nombre": {"toString": "x"}, "icono": 5},
                      {"id": "p4", "nombre": "Normal", "importante": True}],
                  "categorias": [
                      {"id": "c1\" onmouseover=\"window.__pwned=6", "nombre": "<iframe src=javascript:window.__pwned=7>", "icono": "🫙",
                       "color": "red;}</style><img src=x onerror=window.__pwned=8>\" x=\"",
                       "grupos": [{"id": "g1\"><svg onload=window.__pwned=9>", "nombre": "<img src=x onerror=window.__pwned=10>", "icono": "📁"}],
                       "items": [{"id": "e1\"><img src=x>", "p": "p1", "grupo": "g1\"><svg onload=window.__pwned=9>"},
                                 {"id": "e2", "p": "\"><img src=x onerror=window.__pwned=5>"}, {"id": "e3", "p": "p4"}, {"id": "e4", "p": "no-existe"}]},
                      {"id": "c2", "nombre": "Segunda", "icono": "🧊", "color": "#123456", "items": [{"id": "e5", "p": "p1"}]},
                      "basura", None],
                  "extras": [{"id": "x1\"><img src=x onerror=window.__pwned=11>", "nombre": "<img src=x onerror=window.__pwned=12>", "cantidad": "<b>1</b>"}]}
        path = os.path.join(tmp, "copia-maliciosa.json")
        open(path, "w").write(json.dumps(backup))
        p5.set_input_files("#fileImport", path); p5.wait_for_selector("#hoja[open] [data-ok]"); p5.click("#hoja [data-ok]"); p5.wait_for_timeout(200)
        check(p5.evaluate("datos.categorias.length === 2"), "la copia maliciosa se carga (solo lo válido)")
        # recorrer todas las pantallas con los datos maliciosos
        for i in range(2):
            p5.click(f".tile[data-a=abrir] >> nth={i}"); p5.wait_for_timeout(120)
            p5.click("#top [data-a=catMenu]"); p5.wait_for_timeout(80); p5.click("#hoja [data-x]")
            p5.click("#top [data-a=editar]"); p5.wait_for_timeout(80)
            if p5.locator(".item[data-a=item]").count():
                p5.click(".item[data-a=item] >> nth=0"); p5.wait_for_selector("#hoja[open]"); p5.evaluate("document.querySelector('#hoja').close()")
            p5.click("#top [data-a=editar]"); p5.click("[data-a=volver]"); p5.wait_for_timeout(80)
        p5.evaluate("ui.articulos='lista'; pintar()"); p5.click(".tile[data-a=abrir] >> nth=0"); p5.wait_for_timeout(100); p5.click("[data-a=volver]")
        p5.click("#top [data-a=compra]"); p5.wait_for_selector("#hoja[open] .compra-lista"); p5.click("#hoja .ver-texto summary"); p5.wait_for_timeout(100); p5.click("#hoja [data-cerrar]")
        p5.click("[data-a=accion][data-x=super]"); p5.wait_for_timeout(200); p5.click("[data-r=salir]"); p5.wait_for_timeout(100)
        p5.click("[data-a=accion][data-x=repaso]"); p5.wait_for_timeout(200)
        if hoja(p5).count():
            p5.click("#hoja [data-r=todo]")
        p5.wait_for_timeout(200); p5.click("[data-r=salir]"); p5.wait_for_timeout(100)
        p5.fill("#buscar", '<img src=x onerror="window.__pwned=13">'); p5.wait_for_timeout(150); p5.fill("#buscar", "img"); p5.wait_for_timeout(150); p5.click("[data-a=limpiar]")
        p5.click("[data-a=accion][data-x=pegar]"); p5.wait_for_selector("#hoja textarea[name=texto]")
        p5.fill("#hoja textarea[name=texto]", '☐ <img src=x onerror="window.__pwned=14">\n☐ 2 <svg onload=window.__pwned=15>\n</textarea><script>window.__pwned=16</script>')
        p5.click("#hoja [data-analizar]"); p5.wait_for_timeout(200); p5.evaluate("document.querySelector('#hoja').close()")
        p5.evaluate("menuGeneral()"); p5.click("#hoja [data-m=ajustes]"); p5.wait_for_timeout(100)
        p5.fill("#hoja input[name=prompt]", '"><img src=x onerror=window.__pwned=17>'); p5.press("#hoja input[name=prompt]", "Tab"); p5.click("#hoja [data-x]")
        p5.evaluate("menuGeneral()"); p5.click("#hoja [data-m=ajustes]"); p5.wait_for_timeout(100); p5.click("#hoja [data-x]")
        p5.evaluate("celebrarCategoria(datos.categorias[0]); toast(datos.productos[0].nombre)"); p5.wait_for_timeout(200)
        def injected(pg):
            return pg.evaluate("""() => document.querySelectorAll('img,svg,iframe,object,embed,math,form form').length
                + [...document.scripts].filter(s => !/\\/(tema|lista|app)\\.js$/.test(s.src)).length
                + [...document.querySelectorAll('*')].filter(el => [...el.attributes].some(a => /^on/i.test(a.name))).length""")
        check(p5.evaluate("window.__pwned === undefined"), "ningún texto malicioso se ejecuta")
        check(injected(p5) == 0, "no aparecen etiquetas ni atributos inyectados en la página")
        check(p5.evaluate("({}).polluted === undefined && Object.getPrototypeOf(datos) === Object.prototype"), "la copia no puede contaminar objetos (__proto__)")
        check(p5.evaluate("[...datos.productos, ...datos.categorias, ...datos.extras, ...datos.categorias.flatMap(c=>[...c.grupos, ...c.items])].every(x => /^[A-Za-z0-9_-]{1,40}$/.test(x.id))"), "todos los identificadores son seguros")
        check(p5.evaluate("datos.categorias.every(c => /^#[0-9a-fA-F]{3,8}$/.test(c.color))"), "los colores no válidos se sustituyen")
        check(p5.evaluate("datos.productos.every(p => typeof p.nombre === 'string' && typeof p.icono === 'string' && typeof p.tengo === 'boolean') && !datos.productos.some(p => p.nombre === '[object Object]')"), "se descartan campos con tipos no válidos")
        check(p5.evaluate("(() => { const c = datos.categorias[0]; return c.items.length === 3 && c.items.every(e => datos.productos.some(p => p.id === e.p)) && c.items[0].grupo === c.grupos[0].id && datos.productos.find(p => p.id === c.items[1].p).nombre === 'Leche'; })()"), "las referencias entre productos y subcategorías se conservan al limpiar")
        # lista compartida desde otra app (Keep) y atajos con texto malicioso
        p5.goto(app + "?text=" + "%3Cimg%20src%3Dx%20onerror%3Dwindow.__pwned%3D18%3E%0A%3C%2Ftextarea%3E%3Cscript%3Ewindow.__pwned%3D19%3C%2Fscript%3E&title=%3Csvg%20onload%3Dwindow.__pwned%3D20%3E")
        p5.wait_for_selector("#hoja[open] [data-res] .imp-fila"); p5.wait_for_timeout(200)
        check(p5.evaluate("window.__pwned === undefined") and injected(p5) == 0, "una lista compartida maliciosa no se ejecuta")
        check(p5.evaluate("location.search === ''"), "el texto compartido se quita de la dirección")
        p5.evaluate("document.querySelector('#hoja').close()")
        # almacenamiento manipulado por otra app del dominio
        p5.evaluate("""localStorage.setItem('despensa_ui', '{"__proto__":{"polluted":1},"tema":"<img src=x onerror=window.__pwned=21>","articulos":"<svg>","ocultar":"x","listaAgrupar":"<b>","promptGemini":7,"ultimaCopia":"<img src=x>"}');
                       const d = JSON.parse(localStorage.getItem('despensa_v1')); d.categorias[0].color = '" onmouseover="window.__pwned=22'; d.categorias[0].id = '"><img src=x onerror=window.__pwned=23>';
                       localStorage.setItem('despensa_v1', JSON.stringify(d));""")
        p5.reload(); p5.wait_for_selector(".tile[data-a=abrir]")
        p5.evaluate("menuGeneral()"); p5.click("#hoja [data-m=ajustes]"); p5.wait_for_timeout(100)
        check(p5.evaluate("window.__pwned === undefined && ({}).polluted === undefined && ui.articulos==='rejilla' && ui.tema==='auto' && ui.ocultar===true && typeof ui.promptGemini==='string' && ui.ultimaCopia===undefined"), "las preferencias manipuladas se descartan")
        check(injected(p5) == 0 and p5.evaluate("/^#/.test(datos.categorias[0].color) && /^[A-Za-z0-9_-]+$/.test(datos.categorias[0].id)"), "los datos guardados manipulados se limpian al abrir")
        p5.evaluate("document.querySelector('#hoja').close()")
        no_secrets_visible(p5, "XSS")
        check(not err5, f"sin errores de JavaScript {err5[:2]}")
        assert_own_access(p5, "XSS")
        ctx5.close()

        print("\n[4] Dentro de un iframe de otra web (clickjacking)")
        ctx6 = new_context(browser, requests=reqs); p6 = ctx6.new_page()
        p6.goto(f"http://127.0.0.1:{port}/evil.html"); p6.wait_for_timeout(1500)
        fr = next((f for f in p6.frames if "/despensa/" in f.url), None)
        hidden = fr is None or fr.evaluate("getComputedStyle(document.documentElement).display === 'none'")
        check(hidden, "la app no se muestra dentro de otra web")
        ctx6.close()

        print("\n[5] Service worker y uso sin conexión")
        ctx7 = new_context(browser, sw="allow", requests=reqs); p7 = ctx7.new_page()
        plant_foreign_secrets(p7, base)   # incluye la caché «habitos-v9» de otra app
        p7.goto(app); p7.wait_for_selector(".tile[data-a=abrir]")
        p7.evaluate("navigator.serviceWorker.ready.then(()=>true)"); p7.reload(); p7.wait_for_selector(".tile[data-a=abrir]")
        p7.wait_for_function("navigator.serviceWorker.controller !== null", timeout=15000)
        del SERVED[:]
        p7.goto(app + "?text=" + SHARED_SECRET_TEXT); p7.wait_for_selector("#hoja[open] textarea[name=texto]")
        check(SHARED_SECRET_TEXT in p7.input_value("#hoja textarea[name=texto]"), "una lista compartida llega a la app")
        check(not any(SHARED_SECRET_TEXT in s for s in SERVED), "el texto compartido no se envía al servidor (GitHub)")
        p7.goto(app + "?abrir=compra"); p7.wait_for_selector("#hoja[open] .compra-lista")
        p7.wait_for_timeout(800)
        keys = p7.evaluate("caches.keys()")
        check("habitos-v9" in keys, "el service worker no borra la caché de otras apps")
        own = [k for k in keys if k.startswith("despensa-")]
        check(len(own) == 1, f"una sola caché propia {own}")
        urls = p7.evaluate("(async()=>{ const c=await caches.open('" + (own[0] if own else "x") + "'); return (await c.keys()).map(r=>r.url); })()")
        check(urls and all(urlparse(u).path.startswith("/despensa/") for u in urls), f"solo guarda archivos de la app ({len(urls)})")
        check(not any("?" in u for u in urls), "en la caché no quedan textos compartidos ni parámetros")
        ctx7.set_offline(True); p7.goto(app); p7.wait_for_selector(".tile[data-a=abrir]", timeout=10000)
        check(p7.locator(".tile[data-a=abrir]").count() >= 3, "funciona sin conexión")
        p7.goto(app + "?abrir=super"); p7.wait_for_timeout(500)
        check(p7.locator(".tile[data-a=abrir]").count() >= 3, "los atajos del icono funcionan sin conexión")
        check(HAB_TOKEN not in p7.evaluate("document.body.innerText"), "sin conexión no sirve contenido de otras apps")
        ctx7.set_offline(False)
        ctx7.close()

        print("\n[6] Conexiones")
        blob = json.dumps(reqs)
        check(not any(s in blob for s in SECRETS_OF_OTHERS), "nunca envía secretos de otras apps")
        ext = sorted({urlparse(r["url"]).hostname for r in reqs})
        check(set(ext) <= {"wa.me"}, f"solo sale de la app cuando tú pulsas WhatsApp/Gemini {ext}")
        browser.close()
    srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    static_checks()
    browser_checks()
    print("\n" + ("TODO CORRECTO" if not failures else f"{len(failures)} FALLOS:\n- " + "\n- ".join(failures)))
    sys.exit(1 if failures else 0)
