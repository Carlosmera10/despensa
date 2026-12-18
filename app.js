// Mi despensa: todo se guarda en este móvil (localStorage, claves despensa_v1 y despensa_ui).
// Seguridad (todas las apps de carlosmera10.github.io comparten el almacenamiento del navegador):
//  - Solo lee y escribe sus dos claves propias; nunca recorre ni lee las de otras apps.
//  - Todo texto que viene de fuera (copias, listas pegadas o compartidas, lo que escribes) se muestra
//    escapado con esc(); las copias y lo guardado se reconstruyen con limpiarDatos() antes de usarse.
//  - No se conecta a ningún sitio: solo abre WhatsApp o Gemini cuando tú lo pulsas.
// Idea: marcas lo que TIENES en casa; lo que queda sin marcar es la lista de la compra.
// Los productos son únicos: si «Huevos» está en Comida y en Cena, es el mismo y se marca a la vez.
const CLAVE = "despensa_v1";
const CLAVE_UI = "despensa_ui";
const COLORES = ["#dc2626", "#ca8a04", "#65a30d", "#0d9488", "#9333ea", "#0284c7", "#ea580c", "#db2777", "#92400e", "#4f46e5"];
const EMOJIS = ("🛒 🫙 🥫 🧊 ❄️ 🥣 🍲 🌙 🍽️ " +
  "☕ 🍵 🥛 🧃 🧋 🍫 🍪 🥐 🍞 🥖 🫓 🌯 🥨 🧇 🥞 🌽 🌾 🍯 🍓 🧈 🧀 🥚 " +
  "🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍒 🍑 🥭 🍍 🥥 🥝 🫐 🥑 " +
  "🍅 🥕 🧅 🧄 🥔 🥦 🥬 🥒 🫑 🌶️ 🍆 🎃 🍄 🫛 🥜 🫘 " +
  "🍗 🍖 🥩 🥓 🦃 🐓 🐟 🐠 🦐 🦑 🐙 🍤 🍣 " +
  "🍚 🍛 🍝 🍜 🍕 🥗 🥙 🌮 🍔 🍟 🥪 🫕 🥘 🧂 🫒 🥤 🍷 🍺 💧 " +
  "🧼 🧴 🪥 🦷 🧻 🪒 💊 🩹 🧽 🧺 🧪 🪣 🧹 🗑️ 🧯 💡 🔋 " +
  "🐦 🦜 🐶 🐱 👶 ⭐ ❤️ 📌").split(" ");

let datos;
let ui = { ocultar: true, articulos: "rejilla", tema: "auto", fiesta: true, listaAgrupar: true, listaEmojis: true,
  promptGemini: "Añade estos productos a mi lista de la compra:" };
let vista = null;        // null = inicio (rejilla); si no, id de la categoría abierta
let editando = false;
let verOcultos = false;  // «Mostrar» dentro de una categoría (solo mientras estás en ella)
let deshacer = null;

const $ = s => document.querySelector(s);
// La política de seguridad (CSP) no permite estilos escritos dentro del HTML. Los estilos que cambian
// (colores de categoría, porcentajes) se escriben como data-st="…" y aquí se aplican con el CSSOM,
// que sí está permitido. Sus valores son números o colores ya validados.
function aplicarEstilos(raiz) {
  if (!raiz || raiz.nodeType !== 1) return;
  const els = raiz.matches("[data-st]") ? [raiz, ...raiz.querySelectorAll("[data-st]")] : raiz.querySelectorAll("[data-st]");
  els.forEach(el => { el.style.cssText = el.dataset.st; el.removeAttribute("data-st"); });
}
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(aplicarEstilos))).observe(document.body, { childList: true, subtree: true });
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Para reconocer el mismo producto aunque se escriba con mayúsculas o sin tildes
const clave = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// ---------- Datos ----------
// datos = { version, productos: [{id, nombre, icono, nota, importante, tengo, omitido}],
//           categorias: [{id, nombre, icono, color, grupos: [{id, nombre, icono, cerrado}], items: [{id, p (id del producto), grupo}]}] }
function nuevoProducto(d, icono, nombre, imp, nota) {
  let p = d.productos.find(x => clave(x.nombre) === clave(nombre));
  if (!p) {
    p = { id: uid(), nombre, icono: icono || "🛒", nota: nota || "", cantidad: "", importante: !!imp, tengo: false, omitido: false, carro: false };
    d.productos.push(p);
  }
  return p;
}
function desdeOriginal() {
  const d = { version: 1, productos: [], categorias: [], extras: [] };
  LISTA_ORIGINAL.forEach(([icono, nombre, entradas], i) => {
    const c = { id: uid(), icono, nombre, color: COLORES[i % COLORES.length], grupos: [], items: [] };
    const meter = (e, grupo) => {
      const p = nuevoProducto(d, e[0], e[1], e[2], e[3]);
      if (!c.items.some(x => x.p === p.id)) c.items.push({ id: uid(), p: p.id, grupo });
    };
    entradas.forEach(e => {
      if (Array.isArray(e[2])) {
        const g = { id: uid(), icono: e[0], nombre: e[1] };
        c.grupos.push(g);
        e[2].forEach(x => meter(x, g.id));
      } else meter(e, "");
    });
    d.categorias.push(c);
  });
  return d;
}
// ---------- Seguridad: limpiar todo lo que viene de fuera ----------
// Una copia de seguridad (o lo guardado en el navegador, que comparten todas las apps de
// carlosmera10.github.io) puede venir manipulada. Se reconstruye campo a campo: solo textos,
// sí/no, identificadores [A-Za-z0-9_-] y colores #rrggbb. Lo demás se descarta.
const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR_OK = /^#[0-9a-fA-F]{3,8}$/;
const texto = (v, max) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "").slice(0, max);
function limpiarDatos(entrada) {
  if (!entrada || typeof entrada !== "object" || !Array.isArray(entrada.categorias) || !Array.isArray(entrada.productos)) return null;
  const usados = new Set();
  const nuevoId = v => {
    let id = typeof v === "string" && ID_OK.test(v) && !usados.has(v) ? v : "";
    while (!id || usados.has(id) || !ID_OK.test(id)) id = uid();
    usados.add(id); return id;
  };
  const esObj = x => x && typeof x === "object" && !Array.isArray(x);
  const mapaP = new Map(), productos = [];
  entrada.productos.slice(0, 5000).forEach(p => {
    if (!esObj(p)) return;
    const nombre = texto(p.nombre, 200).trim(); if (!nombre) return;
    const id = nuevoId(p.id);
    if (typeof p.id === "string" && !mapaP.has(p.id)) mapaP.set(p.id, id);
    productos.push({ id, nombre, icono: texto(p.icono, 32).trim() || "🛒", nota: texto(p.nota, 500), cantidad: texto(p.cantidad, 60),
      importante: p.importante === true, tengo: p.tengo === true, omitido: p.omitido === true, carro: p.carro === true });
  });
  const categorias = [];
  entrada.categorias.slice(0, 300).forEach((c, i) => {
    if (!esObj(c)) return;
    const nombre = texto(c.nombre, 120).trim(); if (!nombre) return;
    const grupos = [], mapaG = new Map();
    (Array.isArray(c.grupos) ? c.grupos : []).slice(0, 300).forEach(g => {
      if (!esObj(g)) return;
      const gn = texto(g.nombre, 120).trim(); if (!gn) return;
      const gid = nuevoId(g.id);
      if (typeof g.id === "string" && !mapaG.has(g.id)) mapaG.set(g.id, gid);
      grupos.push({ id: gid, nombre: gn, icono: texto(g.icono, 32).trim() || "📁", cerrado: g.cerrado === true });
    });
    const items = [], dentro = new Set();
    (Array.isArray(c.items) ? c.items : []).slice(0, 5000).forEach(e => {
      if (!esObj(e)) return;
      const pid = typeof e.p === "string" ? mapaP.get(e.p) : undefined;
      if (!pid || dentro.has(pid)) return;
      dentro.add(pid);
      items.push({ id: nuevoId(e.id), p: pid, grupo: (typeof e.grupo === "string" && mapaG.get(e.grupo)) || "" });
    });
    categorias.push({ id: nuevoId(c.id), nombre, icono: texto(c.icono, 32).trim() || "🫙",
      color: typeof c.color === "string" && COLOR_OK.test(c.color) ? c.color : COLORES[i % COLORES.length], grupos, items });
  });
  const extras = (Array.isArray(entrada.extras) ? entrada.extras : []).slice(0, 1000).filter(esObj).map(x => ({
    id: nuevoId(x.id), nombre: texto(x.nombre, 200).trim(), cantidad: texto(x.cantidad, 60), carro: x.carro === true
  })).filter(x => x.nombre);
  return { version: 1, productos, categorias, extras };
}
// Preferencias de pantalla: solo las claves y valores conocidos
function limpiarUi(u) {
  const out = {};
  if (!u || typeof u !== "object") return out;
  ["ocultar", "fiesta", "listaAgrupar", "listaEmojis"].forEach(k => { if (typeof u[k] === "boolean") out[k] = u[k]; });
  if (u.articulos === "lista" || u.articulos === "rejilla") out.articulos = u.articulos;
  if (u.tema === "auto" || u.tema === "claro" || u.tema === "oscuro") out.tema = u.tema;
  if (typeof u.promptGemini === "string" && u.promptGemini.trim()) out.promptGemini = u.promptGemini.slice(0, 300);
  if (Number.isFinite(u.ultimaCopia)) out.ultimaCopia = u.ultimaCopia;
  return out;
}
function cargar() {
  // Solo lee sus dos claves propias (despensa_v1 y despensa_ui); nunca las de otras apps.
  try { ui = { ...ui, ...limpiarUi(JSON.parse(localStorage.getItem(CLAVE_UI))) }; } catch (e) {}
  try {
    const d = limpiarDatos(JSON.parse(localStorage.getItem(CLAVE)));
    if (d) return d;
  } catch (e) {}
  return desdeOriginal();
}
function guardar() {
  // Quita productos que ya no están en ninguna categoría
  const usados = new Set(datos.categorias.flatMap(c => c.items.map(e => e.p)));
  datos.productos = datos.productos.filter(p => usados.has(p.id));
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}
function guardarUi() { localStorage.setItem(CLAVE_UI, JSON.stringify(ui)); }
const copia = () => JSON.parse(JSON.stringify(datos));

const prod = id => datos.productos.find(p => p.id === id);
// Cantidad: «6» se ve como «×6»; «2 docenas» o «1 kg» tal cual
const esNum = c => /^\d+([.,]\d+)?$/.test(String(c).trim());
const fmtCant = c => esNum(c) ? "×" + String(c).trim() : String(c).trim();
const pillCant = (c, cls) => c ? `<span class="${cls}">${esc(fmtCant(c))}</span>` : "";
function lineaTexto(p, emojis) {
  const c = (p.cantidad || "").trim();
  return (emojis && p.icono ? p.icono + " " : "") + p.nombre + (c ? (esNum(c) ? ` ×${c}` : ` – ${c}`) : "") + (p.nota ? ` (${p.nota})` : "");
}
const cat = id => datos.categorias.find(c => c.id === id);
const dondeEsta = pid => datos.categorias.filter(c => c.items.some(e => e.p === pid));
// Entradas de una categoría en el orden en que se ven: sueltas primero y luego cada subcategoría
function ordenadas(c) {
  const sueltas = c.items.filter(e => !e.grupo || !c.grupos.some(g => g.id === e.grupo));
  return sueltas.concat(c.grupos.flatMap(g => c.items.filter(e => e.grupo === g.id)));
}
const prodsDe = items => [...new Set(items.map(e => e.p))].map(prod).filter(Boolean);
const todos = () => { const s = new Set(datos.categorias.flatMap(c => c.items.map(e => e.p))); return datos.productos.filter(p => s.has(p.id)); };

// Cuentas: lo marcado como «no hace falta» no cuenta.
function cuenta(prods) {
  const activos = prods.filter(p => !p.omitido);
  const t = activos.filter(p => p.tengo).length;
  return { n: activos.length, d: t, omit: prods.length - activos.length, falta: activos.length - t };
}
const todoListo = () => { const t = cuenta(todos()); return t.n > 0 && t.falta === 0; };

const GRUPO_EXTRAS = { id: "__extras", icono: "📝", nombre: "Otras cosas", color: "#7c6a5a" };
// Lo que hay que comprar, sin repetir, agrupado por la primera categoría donde aparece
function paraComprar(incluirTengo = null) {
  const vistos = new Set(), out = [];
  datos.categorias.forEach(c => {
    const ps = [];
    ordenadas(c).forEach(e => {
      const p = prod(e.p); if (!p || vistos.has(p.id)) return;
      vistos.add(p.id);
      if (p.omitido) return;
      if (!p.tengo || (incluirTengo && incluirTengo.has(p.id))) ps.push(p);
    });
    if (ps.length) out.push({ c, ps });
  });
  if (datos.extras.length) out.push({ c: GRUPO_EXTRAS, ps: datos.extras.map(x => ({ ...x, icono: "📝", extra: true })) });
  return out;
}

// ---------- Navegación (el botón atrás del móvil vuelve al inicio) ----------
function abrirCategoria(id) {
  if (vista === id) return;
  vista = id;
  history.pushState({ cat: id }, "", "#" + id);
  window.scrollTo(0, 0);
  pintar();
}
function volver() {
  if (history.state && history.state.cat) history.back();
  else { vista = null; history.replaceState(null, "", location.pathname); pintar(); }
}
window.addEventListener("popstate", e => {
  if (pantalla && !(e.state && e.state.pantalla)) cerrarPantalla();
  if (e.state && e.state.pantalla) return;
  vista = e.state && e.state.cat && cat(e.state.cat) ? e.state.cat : null;
  if ($("#hoja").open) $("#hoja").close();
  window.scrollTo(0, 0);
  pintar();
});

// ---------- Cabecera compacta ----------
let compacto = false;
window.addEventListener("scroll", () => {
  const y = window.scrollY;
  const sobra = document.documentElement.scrollHeight - window.innerHeight;
  const nuevo = compacto ? y > 20 : (y > 90 && sobra > 260);
  if (nuevo !== compacto) { compacto = nuevo; document.body.classList.toggle("compacto", compacto); }
}, { passive: true });

// ---------- Pintar ----------
let vistaPintada = null;
function pintar() {
  if (vista && !cat(vista)) vista = null;
  if (vista !== vistaPintada) { verOcultos = false; vistaPintada = vista; }
  document.body.classList.toggle("editing", editando);
  $("#barra").hidden = !!vista || editando;
  pintarCabecera();
  if (vista) pintarCategoria(cat(vista)); else pintarInicio();
}

function pintarCabecera() {
  const t = cuenta(todos());
  const pct = t.n ? Math.round(t.d / t.n * 100) : 0;
  const editBtn = `<button class="icon-btn" data-a="editar" aria-pressed="${editando}" aria-label="Añadir y editar">✏️</button>`;
  const carro = `<button class="icon-btn carrito" data-a="compra" aria-label="Lista de la compra">🛒${t.falta ? `<b>${t.falta}</b>` : ""}</button>`;
  const banner = editando ? `<div class="edit-banner grande">${vista ? `Toca un producto para cambiarlo; ${ui.articulos === "lista" ? "↑ ↓" : "◀ ▶"} para ordenar.` : "Toca una categoría para cambiarla; ◀ ▶ para ordenar."}</div>` : "";
  let html;
  if (!vista) {
    const sub = t.n === 0 ? "Añade productos con ✏️" : t.d === 0 ? "Marca lo que tienes en casa" : t.falta === 0 ? "¡No falta nada! 🎉" :
      `Faltan ${t.falta} para la compra${t.omit ? ` · ${t.omit} no hacen falta` : ""}`;
    html = `<div class="top-row">
        <h1><span class="logo">🫙</span> Mi despensa <span class="solo-mini mini-txt">· ${t.d} de ${t.n}</span></h1>
        <span class="mini-pct solo-mini">${pct}%</span>
        ${carro}${editBtn}<button class="icon-btn" data-a="menu" aria-label="Más opciones">⋯</button>
      </div>
      <div class="total grande">
        <div class="ring" data-st="--p:${pct}"><span>${pct}%</span></div>
        <div class="total-txt"><strong>Tienes ${t.d} de ${t.n}</strong><span>${sub}</span></div>
        <button class="reset-btn" data-a="reiniciar">🔄 Revisar</button>
      </div>
      <div class="mini-bar solo-mini"><i data-st="width:${pct}%"></i></div>
      ${banner}`;
  } else {
    const c = cat(vista), k = cuenta(prodsDe(c.items));
    const p = k.n ? Math.round(k.d / k.n * 100) : 0;
    html = `<div class="top-row">
        <button class="icon-btn" data-a="volver" aria-label="Volver a las categorías">←</button>
        <div class="cat-title"><span class="big">${esc(c.icono)}</span>
          <div><strong>${esc(c.nombre)}</strong><span>${k.d} de ${k.n}${k.falta ? ` · 🛒 ${k.falta}` : " · ¡no falta nada!"}${k.omit ? ` · ${k.omit} no` : ""}</span></div></div>
        ${carro}${editBtn}<button class="icon-btn" data-a="catMenu" aria-label="Opciones de la categoría">⋯</button>
      </div>
      <div class="mini-bar"><i data-st="width:${p}%"></i></div>
      ${banner}`;
  }
  $("#top").innerHTML = html;
}

function pintarInicio() {
  if (busqueda.trim() && !editando) return pintarBusqueda();
  const cats = datos.categorias;
  const visibles = [], completas = [];
  cats.forEach((c, i) => {
    const k = cuenta(prodsDe(c.items));
    if (ui.ocultar && !editando && k.n > 0 && k.falta === 0) completas.push(c); else visibles.push([c, i, k]);
  });
  let html = `<div class="rejilla">` + visibles.map(([c, i, k]) => {
    const pct = k.n ? Math.round(k.d / k.n * 100) : 0, completa = k.n > 0 && k.falta === 0;
    return `<button class="tile${completa ? " completa" : ""}" data-c="${esc(c.id)}" data-a="abrir" data-st="--c:${esc(c.color)};--p:${pct}">
      <span class="tapa"></span>
      <span class="vidrio"><span class="relleno"></span></span>
      ${!editando && k.falta && !completa ? `<span class="falta" title="Para la compra">🛒 ${k.falta}</span>` : ""}
      <span class="mvs"><span class="mv" role="button" data-a="catIzq" ${i === 0 ? 'aria-disabled="true" data-st="opacity:.3"' : ""}>◀</span>
        <span class="mv" role="button" data-a="catDer" ${i === cats.length - 1 ? 'aria-disabled="true" data-st="opacity:.3"' : ""}>▶</span></span>
      <span class="etiqueta">${esc(c.icono)}</span>
      <strong>${esc(c.nombre)}</strong>
      <small>${editando ? "✏️ Toca para editar" : k.n === 0 ? "Vacía" : completa ? "✓ No falta nada" : `Tienes ${k.d} de ${k.n}`}</small>
    </button>`;
  }).join("") + (editando ? `<button class="tile tile-nueva" data-a="nuevaCat" data-st="--c:var(--accent);--p:0"><span class="tapa"></span><span class="etiqueta">＋</span><strong>Nueva categoría</strong><small>Toca para crearla</small></button>` : "") + `</div>`;
  if (completas.length) {
    html += `<div class="completas">✓ Al completo:` + completas.map(c =>
      `<button data-c="${esc(c.id)}" data-a="abrir">${esc(c.icono + " " + c.nombre)}</button>`).join("") + `</div>`;
  }
  if (!editando && cats.length) {
    const t = cuenta(todos());
    html += `<button class="big-compra" data-a="compra"><span class="bc-ico">🛒</span>
      <span class="bc-txt"><strong>Lista de la compra</strong><small>${t.falta ? "Copiar o mandar por WhatsApp o a Gemini" : "No falta nada ahora mismo"}</small></span>
      <span class="n">${t.falta}</span></button>`;
  }
  $("#lista").innerHTML = html;
  const vacio = $("#vacio");
  vacio.hidden = cats.length > 0;
  vacio.innerHTML = "<b>🫙</b>La despensa no tiene categorías. Pulsa ✏️ para crear una.";
}

function otrasCats(p, c) { return dondeEsta(p.id).filter(x => x !== c); }

function celdaItem(e, p, c, primero, ultimo) {
  const otras = otrasCats(p, c);
  return `
    <li class="celda" data-i="${esc(e.id)}">
      <div class="item card${p.tengo ? " tengo" : ""}${p.omitido ? " omitido" : ""}${p.importante ? " imp" : ""}" data-a="item">
        ${p.importante ? '<span class="c-star">⭐</span>' : ""}
        ${otras.length ? `<span class="c-link" title="También en ${esc(otras.map(x => x.nombre).join(", "))}">🔗</span>` : ""}
        <span class="c-check">${p.tengo ? "✓" : p.omitido ? "🚫" : ""}</span>
        <span class="c-ico">${esc(p.icono || "🛒")}</span>
        <span class="c-name">${esc(p.nombre)}</span>
        ${p.omitido ? '<span class="c-omit">No hace falta</span>' : ""}${pillCant(p.cantidad, "c-cant")}${p.nota ? `<span class="c-note">📝 ${esc(p.nota)}</span>` : ""}
        <span class="mover">
          <button class="mv" data-a="itUp" aria-label="Mover antes" ${primero ? "disabled" : ""}>◀</button>
          <button class="mv" data-a="itDown" aria-label="Mover después" ${ultimo ? "disabled" : ""}>▶</button></span>
      </div>
    </li>`;
}

function filaItem(e, p, c, primero, ultimo) {
  const otras = otrasCats(p, c);
  return `
    <li class="wrap${e.grupo ? " en-grupo" : ""}" data-i="${esc(e.id)}">
      <div class="sw-bg"><span class="l">✓ Lo tengo</span><span class="r">No hace falta 🚫</span></div>
      <div class="item${p.tengo ? " tengo" : ""}${p.omitido ? " omitido" : ""}${p.importante ? " imp" : ""}" data-a="item">
        <span class="it-ico">${esc(p.icono || "🛒")}</span>
        <span class="it-txt"><div class="it-name">${esc(p.nombre)}${p.importante ? '<span class="star">⭐</span>' : ""}</div>
          ${p.omitido ? '<div class="it-omit">Esta vez no hace falta</div>' : ""}${p.cantidad || p.nota ? `<div class="pills">${pillCant(p.cantidad, "it-cant")}${p.nota ? `<span class="it-note">📝 ${esc(p.nota)}</span>` : ""}</div>` : ""}
          ${otras.length ? `<div class="it-link">🔗 También en ${esc(otras.map(x => x.nombre).join(", "))}</div>` : ""}</span>
        <span class="mover">
          <button class="mv" data-a="itUp" aria-label="Subir" ${primero ? "disabled" : ""}>↑</button>
          <button class="mv" data-a="itDown" aria-label="Bajar" ${ultimo ? "disabled" : ""}>↓</button></span>
        <span class="check">${p.tengo ? "✓" : p.omitido ? "🚫" : ""}</span>
      </div>
    </li>`;
}

function pintarCategoria(c) {
  $("#vacio").hidden = true;
  const ocultando = ui.ocultar && !editando && !verOcultos;
  const visible = e => { const p = prod(e.p); return p && (!ocultando || (!p.tengo && !p.omitido)); };
  const lista = c.items.filter(visible);
  const ocultos = c.items.length - lista.length;
  const secciones = [{ g: null, items: c.items.filter(e => !e.grupo || !c.grupos.some(g => g.id === e.grupo)) }]
    .concat(c.grupos.map(g => ({ g, items: c.items.filter(e => e.grupo === g.id) })));
  const rej = ui.articulos !== "lista";
  const pinta = rej ? celdaItem : filaItem;
  let html = `<div class="panel${rej ? " panel-rejilla" : ""}" data-st="--c:${esc(c.color)}"><ul class="items${rej ? " rejilla-items" : ""}">`;
  secciones.forEach(({ g, items }) => {
    const vis = items.filter(visible);
    if (g) {
      if (!vis.length && !editando) return;
      const k = cuenta(prodsDe(items)), cerrado = g.cerrado && !editando;
      const lleno = k.n > 0 && k.falta === 0;
      html += `<li class="grupo${cerrado ? " cerrado" : ""}${lleno ? " completo" : ""}" data-g="${esc(g.id)}" data-a="grupo">
        <span class="g-ico">${esc(g.icono || "📁")}</span>
        <span class="g-txt"><strong>${esc(g.nombre)}</strong><small>${lleno ? `✓ No falta nada · ${k.d} de ${k.n}` : `Tienes ${k.d} de ${k.n} · faltan ${k.falta}`}</small></span>
        ${editando ? '<span class="g-edit">✏️</span>' : '<span class="g-chev">▼</span>'}</li>`;
      if (cerrado) return;
    }
    html += vis.map((e, ii) => pinta(e, prod(e.p), c, ii === 0, ii === vis.length - 1)).join("");
    if (g && editando) html += `<li class="ancho"><button class="add-item add-grupo" data-a="addItem" data-g="${esc(g.id)}">＋ Añadir a ${esc(g.nombre)}</button></li>`;
  });
  html += `</ul>`;
  if (!lista.length) html += c.items.length
    ? `<div class="cat-lista-vacia"><b>🎉</b>¡No falta nada en ${esc(c.nombre)}!</div>`
    : `<div class="cat-lista-vacia"><b>🫙</b>Esta categoría está vacía. Pulsa ✏️ para añadir productos.</div>`;
  if (ui.ocultar && !editando && verOcultos) html += `<button class="ocultos" data-a="mostrar">🙈 Volver a ocultar lo que ya tienes</button>`;
  if (ocultando && ocultos) {
    const k = cuenta(prodsDe(c.items));
    const partes = [k.d && `${k.d} que tienes`, k.omit && `${k.omit} que no hacen falta`].filter(Boolean).join(" y ");
    html += `<button class="ocultos" data-a="mostrar">👁️ ${partes} (ocultos) · Mostrar</button>`;
  }
  html += `<button class="add-item" data-a="addItem">＋ Añadir a ${esc(c.nombre)}</button>
    <button class="add-item" data-a="nuevoGrupo">📁 Nueva subcategoría</button></div>`;
  if (!editando && lista.length) html += `<p class="pista">${rej ? "Toca lo que tienes · mantén pulsado si esta vez no hace falta" : "Toca lo que tienes · desliza → «lo tengo», ← «no hace falta»"}</p>`;
  const i = datos.categorias.indexOf(c), ant = datos.categorias[i - 1], sig = datos.categorias[i + 1];
  html += `<div class="sig">
    ${ant ? `<button data-a="ir" data-id="${esc(ant.id)}">◀ <span>${esc(ant.icono + " " + ant.nombre)}</span></button>` : ""}
    ${sig ? `<button data-a="ir" data-id="${esc(sig.id)}"><span>${esc(sig.icono + " " + sig.nombre)}</span> ▶</button>` : `<button data-a="compra">🛒 <span>Lista de la compra</span></button>`}
  </div>`;
  $("#lista").innerHTML = html;
}

// ---------- Acciones ----------
function mover(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }

function cambiar(c, p, campo) {
  const antes = todoListo(), catAntes = cuenta(prodsDe(c.items));
  if (campo === "tengo") { p.tengo = !p.tengo; if (p.tengo) p.omitido = false; }
  else { p.omitido = !p.omitido; if (p.omitido) p.tengo = false; }
  guardar(); pintar();
  if (p.tengo) {
    document.querySelectorAll(".item").forEach(el => { const e = c.items.find(x => x.id === el.closest("[data-i]")?.dataset.i); if (e && e.p === p.id) el.classList.add("pop"); });
    if (navigator.vibrate) navigator.vibrate(15);
  }
  const k = cuenta(prodsDe(c.items));
  const otras = otrasCats(p, c);
  if (!antes && todoListo()) fiesta();
  else if (catAntes.falta > 0 && k.n && k.falta === 0) celebrarCategoria(c);
  else if (p.omitido) toast(`🚫 «${p.nombre}» no hace falta esta vez`);
  else if (otras.length) toast(`🔗 También ${p.tengo ? "marcado" : "desmarcado"} en ${otras.map(x => x.nombre).join(", ")}`);
}

$("#top").addEventListener("click", e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  switch (el.dataset.a) {
    case "editar": editando = !editando; pintar(); break;
    case "menu": menuGeneral(); break;
    case "volver": volver(); break;
    case "catMenu": menuCategoria(cat(vista)); break;
    case "reiniciar": reiniciar(); break;
    case "compra": listaCompra(); break;
  }
});

let tragarClick = false;
$("#lista").addEventListener("click", ev => {
  if (tragarClick) { tragarClick = false; return; }
  const el = ev.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a;
  if (a === "compra") return listaCompra();
  if (clicBusqueda(a, el)) return;
  if (!vista) {
    const c = cat(el.closest("[data-c]")?.dataset.c);
    if (a === "catIzq" || a === "catDer") {
      if (el.getAttribute("aria-disabled")) return;
      mover(datos.categorias, datos.categorias.indexOf(c), a === "catIzq" ? -1 : 1); guardar(); pintar(); return;
    }
    if (a === "abrir") { if (editando) editarCategoria(c); else abrirCategoria(c.id); }
    if (a === "nuevaCat") editarCategoria(null);
    return;
  }
  const c = cat(vista);
  const eId = el.closest("[data-i]")?.dataset.i;
  const idx = eId ? c.items.findIndex(x => x.id === eId) : -1;
  const ent = c.items[idx];
  switch (a) {
    case "itUp": case "itDown": {
      // Intercambia con el vecino de la misma subcategoría
      const mismos = c.items.filter(x => (x.grupo || "") === (ent.grupo || ""));
      const vecino = mismos[mismos.indexOf(ent) + (a === "itUp" ? -1 : 1)];
      if (vecino) { const j = c.items.indexOf(vecino); [c.items[idx], c.items[j]] = [c.items[j], c.items[idx]]; guardar(); pintar(); }
      break;
    }
    case "addItem": editarItem(c, null, el.dataset.g || ""); break;
    case "nuevoGrupo": editarGrupo(c, null); break;
    case "grupo": {
      const g = c.grupos.find(x => x.id === el.dataset.g);
      if (editando) editarGrupo(c, g); else { g.cerrado = !g.cerrado; guardar(); pintar(); }
      break;
    }
    case "mostrar": verOcultos = !verOcultos; pintar(); break;
    case "ir": vista = el.dataset.id; history.replaceState({ cat: vista }, "", "#" + vista); window.scrollTo(0, 0); pintar(); break;
    case "volver": volver(); break;
    case "item": {
      const p = prod(ent.p);
      if (editando) editarItem(c, ent);
      else cambiar(c, p, p.omitido ? "omitido" : "tengo");
      break;
    }
  }
});

// ---------- Deslizar (vista lista): → lo tengo, ← no hace falta ----------
let sw = null;
const UMBRAL = 80;
// En rejilla: mantener pulsado = «no hace falta»
let pulsado = null;
const prodDeEl = el => { const c = cat(vista), e = c.items.find(x => x.id === el.closest("[data-i]").dataset.i); return [c, prod(e.p)]; };
$("#lista").addEventListener("pointerdown", e => {
  if (editando || !vista || ui.articulos === "lista") return;
  const card = e.target.closest(".card"); if (!card) return;
  const x = e.clientX, y = e.clientY;
  card.classList.add("pulsando");
  const t = setTimeout(() => {
    card.classList.remove("pulsando"); pulsado = null;
    tragarClick = true; setTimeout(() => tragarClick = false, 600);
    const [c, p] = prodDeEl(card);
    if (navigator.vibrate) navigator.vibrate(30);
    cambiar(c, p, "omitido");
  }, 550);
  pulsado = { t, card, x, y };
});
const soltar = () => { if (pulsado) { clearTimeout(pulsado.t); pulsado.card.classList.remove("pulsando"); pulsado = null; } };
$("#lista").addEventListener("pointermove", e => { if (pulsado && Math.hypot(e.clientX - pulsado.x, e.clientY - pulsado.y) > 10) soltar(); });
$("#lista").addEventListener("pointerup", soltar);
$("#lista").addEventListener("pointercancel", soltar);
$("#lista").addEventListener("contextmenu", e => { if (e.target.closest(".card")) e.preventDefault(); });

$("#lista").addEventListener("pointerdown", e => {
  if (editando || !vista || ui.articulos !== "lista") return;
  const item = e.target.closest(".item"); if (!item) return;
  sw = { item, bg: item.previousElementSibling, x: e.clientX, y: e.clientY, dx: 0, activo: false, id: e.pointerId };
});
$("#lista").addEventListener("pointermove", e => {
  if (!sw || e.pointerId !== sw.id) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.activo) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 12) return;
    sw.activo = true; sw.item.classList.remove("anim");
    try { sw.item.setPointerCapture(e.pointerId); } catch (_) {}
  }
  sw.dx = dx;
  sw.item.style.transform = `translateX(${dx}px)`;
  sw.bg.className = "sw-bg " + (dx > 0 ? "der" : "izq");
  sw.bg.style.opacity = Math.min(1, Math.abs(dx) / UMBRAL);
});
function finSwipe() {
  if (!sw) return;
  const s = sw; sw = null;
  if (!s.activo) return;
  tragarClick = true; setTimeout(() => tragarClick = false, 350);
  const [c, p] = prodDeEl(s.item);
  s.item.classList.add("anim");
  if (Math.abs(s.dx) >= UMBRAL) {
    const der = s.dx > 0;
    s.item.style.transform = `translateX(${der ? "110%" : "-110%"})`;
    setTimeout(() => {
      if (der && !p.tengo) cambiar(c, p, "tengo");
      else if (!der && !p.omitido) cambiar(c, p, "omitido");
      else pintar();
    }, 180);
  } else {
    s.item.style.transform = "";
    setTimeout(() => { s.bg.className = "sw-bg"; s.bg.style.opacity = ""; }, 200);
  }
}
$("#lista").addEventListener("pointerup", finSwipe);
$("#lista").addEventListener("pointercancel", () => { if (sw && sw.activo) { sw.dx = 0; finSwipe(); } else sw = null; });

function reiniciar() {
  confirmar("🔄 Nueva revisión", "Todo vuelve a quedar sin marcar (también lo que pusiste como «no hace falta») para repasar otra vez la despensa y la nevera. La lista no se borra.", "Empezar", () => {
    guardarDeshacer();
    datos.productos.forEach(p => { p.tengo = false; p.omitido = false; p.carro = false; });
    guardar(); if (vista) volver(); else pintar(); toast("Marca lo que tienes en casa", true);
  });
}

// ---------- Hojas ----------
const hoja = $("#hoja"), form = $("#hojaForm");
function abrir(html, alMontar, clase = "") {
  form.innerHTML = html;
  form.onsubmit = null;
  hoja.className = "hoja " + clase;
  if (!hoja.open) hoja.showModal();
  alMontar && alMontar(form);
}
hoja.addEventListener("click", e => { if (e.target === hoja) hoja.close(); });
const cerrar = () => hoja.close();

function confirmar(titulo, texto, boton, ok, peligro = true) {
  abrir(`<h2>${titulo}</h2><p>${texto}</p>
    <div class="botones"><button type="button" class="btn" data-x>Cancelar</button>
    <button type="button" class="btn ${peligro ? "peligro" : "pri"}" data-ok>${boton}</button></div>`, f => {
    f.querySelector("[data-x]").onclick = cerrar;
    f.querySelector("[data-ok]").onclick = () => { cerrar(); ok(); };
  });
}

function selectorIcono(actual) {
  return `<div class="campo">Icono
    <div class="fila-ico"><span class="preview" id="prev">${esc(actual)}</span>
      <input name="icono" value="${esc(actual)}" maxlength="8" aria-label="Escribe o pega un emoji"></div></div>
    <div class="emojis">${EMOJIS.map(e => `<button type="button" data-e="${e}" class="${e === actual ? "sel" : ""}">${e}</button>`).join("")}</div>`;
}
function montarIcono(f) {
  const inp = f.querySelector("[name=icono]"), prev = f.querySelector("#prev");
  inp.addEventListener("input", () => prev.textContent = inp.value || "🛒");
  f.querySelectorAll("[data-e]").forEach(b => b.onclick = () => ponerIcono(f, b.dataset.e));
}
function ponerIcono(f, e) {
  f.icono.value = f.querySelector("#prev").textContent = e;
  f.querySelectorAll("[data-e]").forEach(x => x.classList.toggle("sel", x.dataset.e === e));
}

function opcionesGrupo(c, actual) {
  return `<option value="">— Sin subcategoría —</option>` +
    c.grupos.map(g => `<option value="${esc(g.id)}" ${g.id === actual ? "selected" : ""}>${esc((g.icono || "📁") + " " + g.nombre)}</option>`).join("") +
    `<option value="__nueva">＋ Nueva subcategoría…</option>`;
}
function chipsCategorias(marcadas) {
  return `<div class="chips">${datos.categorias.map(x =>
    `<button type="button" class="chip" data-cat="${esc(x.id)}" aria-pressed="${marcadas.includes(x.id)}">${esc(x.icono + " " + x.nombre)}</button>`).join("")}</div>`;
}

function editarItem(c, ent, grupoInicial = "", nombreInicial = "") {
  const nuevo = !ent;
  const p = ent ? prod(ent.p) : null;
  const en = p ? dondeEsta(p.id).map(x => x.id) : [c.id];
  abrir(`<h2>${nuevo ? "Nuevo en " + esc(c.nombre) : "Editar producto"}</h2>
    <label class="campo">Nombre<input name="nombre" required value="${esc(p?.nombre || nombreInicial)}" placeholder="Ej.: Aceite de oliva" autocomplete="off" list="productosDL"></label>
    <datalist id="productosDL">${datos.productos.map(x => `<option value="${esc(x.nombre)}">`).join("")}</datalist>
    <p class="aviso-enlace" data-enlace hidden></p>
    ${selectorIcono(p?.icono || "🛒")}
    <div class="dos-campos">
      <label class="campo">Cantidad<input name="cantidad" value="${esc(p?.cantidad || "")}" placeholder="6 · 2 docenas · 1 kg" autocomplete="off"></label>
      <label class="campo">Nota<input name="nota" value="${esc(p?.nota || "")}" placeholder="Ej.: sin lactosa" autocomplete="off"></label>
    </div>
    <label class="campo">Subcategoría en ${esc(c.nombre)}<select name="grupo">${opcionesGrupo(c, ent ? ent.grupo : grupoInicial)}</select></label>
    <label class="campo" data-nueva-g hidden>Nombre de la nueva subcategoría<input name="grupoNuevo" placeholder="Ej.: Lácteos" autocomplete="off"></label>
    <div class="campo">Aparece en
      <small class="ayuda">Si está en varias, al marcarlo en una se marca en todas.</small>
      ${chipsCategorias(en)}</div>
    <label class="toggle">⭐ Importante, que no falte<input type="checkbox" name="imp" ${p?.importante ? "checked" : ""}></label>
    <div class="botones">
      ${nuevo ? `<button type="button" class="btn" data-x>Cancelar</button>` : `<button type="button" class="btn peligro" data-del>🗑️ Borrar</button>`}
      <button class="btn pri">${nuevo ? "Añadir" : "Guardar"}</button></div>`, f => {
    montarIcono(f);
    if (nuevo && !nombreInicial) setTimeout(() => f.nombre.focus(), 50);
    f.querySelectorAll(".chip").forEach(b => b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"));
    // Si escribes un producto que ya existe, avisa de que se enlazará
    const aviso = f.querySelector("[data-enlace]");
    if (nuevo) f.nombre.addEventListener("input", () => {
      const ex = datos.productos.find(x => clave(x.nombre) === clave(f.nombre.value));
      if (ex) {
        const donde = dondeEsta(ex.id);
        aviso.hidden = false;
        aviso.textContent = donde.some(x => x === c)
          ? `«${ex.nombre}» ya está en ${c.nombre}.`
          : `🔗 «${ex.nombre}» ya está en ${donde.map(x => x.nombre).join(", ")}. Se enlazará: al marcarlo aquí se marcará también allí.`;
        ponerIcono(f, ex.icono);
      } else aviso.hidden = true;
    });
    const bloqueNueva = f.querySelector("[data-nueva-g]");
    f.grupo.addEventListener("change", () => { bloqueNueva.hidden = f.grupo.value !== "__nueva"; if (!bloqueNueva.hidden) f.grupoNuevo.focus(); });
    f.querySelector("[data-x]")?.addEventListener("click", cerrar);
    f.querySelector("[data-del]")?.addEventListener("click", () => {
      const borrar = () => {
        guardarDeshacer(); datos.categorias.forEach(x => { x.items = x.items.filter(e => e.p !== p.id); });
        guardar(); cerrar(); pintar(); toast(`«${p.nombre}» borrado`, true);
      };
      const n = dondeEsta(p.id).length;
      if (n > 1) confirmar(`🗑️ Borrar «${esc(p.nombre)}»`, `Está en ${n} categorías y se borrará de todas. Si solo quieres quitarlo de ${esc(c.nombre)}, desmárcala en «Aparece en».`, "Borrar de todas", borrar);
      else borrar();
    });
    f.onsubmit = ev => {
      ev.preventDefault();
      const nombre = f.nombre.value.trim(); if (!nombre) return;
      const sel = [...f.querySelectorAll(".chip[aria-pressed=true]")].map(b => b.dataset.cat);
      if (!sel.length) { toast("Elige al menos una categoría en «Aparece en»"); return; }
      const val = { nombre, icono: f.icono.value.trim() || "🛒", nota: f.nota.value.trim(), cantidad: f.cantidad.value.trim(), importante: f.imp.checked };
      let grupo = f.grupo.value;
      if (grupo === "__nueva") {
        const gn = f.grupoNuevo.value.trim();
        if (!gn) { f.grupoNuevo.focus(); return; }
        const g = { id: uid(), nombre: gn, icono: val.icono };
        c.grupos.push(g); grupo = g.id;
      }
      if (nuevo) {
        let pr = datos.productos.find(x => clave(x.nombre) === clave(nombre));
        const yaEstaba = pr ? dondeEsta(pr.id) : [];
        if (!pr) { pr = { id: uid(), tengo: false, omitido: false, carro: false, ...val }; datos.productos.push(pr); }
        let nuevos = 0;
        sel.forEach(cid => { const cc = cat(cid); if (!cc.items.some(x => x.p === pr.id)) { cc.items.push({ id: uid(), p: pr.id, grupo: cc === c ? grupo : "" }); nuevos++; } });
        guardar(); pintar();
        if (!nuevos) toast(`«${pr.nombre}» ya estaba en ${yaEstaba.map(x => x.nombre).join(", ")}`);
        else if (yaEstaba.length) toast(`🔗 ${pr.icono} ${pr.nombre} enlazado con ${yaEstaba.map(x => x.nombre).join(", ")}`);
        else toast(`${pr.icono} ${nombre} añadido${sel.length > 1 ? ` en ${sel.length} categorías` : ""}`);
        editarItem(c, null, grupo); // para seguir añadiendo
      } else {
        Object.assign(p, val);
        ent.grupo = grupo;
        datos.categorias.forEach(cc => {
          const tiene = cc.items.some(x => x.p === p.id);
          if (sel.includes(cc.id) && !tiene) cc.items.push({ id: uid(), p: p.id, grupo: "" });
          if (!sel.includes(cc.id) && tiene) cc.items = cc.items.filter(x => x.p !== p.id);
        });
        guardar(); cerrar(); pintar();
      }
    };
  });
}

function editarCategoria(c) {
  const nueva = !c;
  abrir(`<h2>${nueva ? "Nueva categoría" : "Editar categoría"}</h2>
    <label class="campo">Nombre<input name="nombre" required value="${esc(c?.nombre || "")}" placeholder="Ej.: Bebidas" autocomplete="off"></label>
    ${selectorIcono(c?.icono || "🫙")}
    <div class="botones">
      ${nueva ? `<button type="button" class="btn" data-x>Cancelar</button>` : `<button type="button" class="btn peligro" data-del>🗑️ Borrar</button>`}
      <button class="btn pri">${nueva ? "Crear" : "Guardar"}</button></div>`, f => {
    montarIcono(f);
    if (nueva) setTimeout(() => f.nombre.focus(), 50);
    f.querySelector("[data-x]")?.addEventListener("click", cerrar);
    f.querySelector("[data-del]")?.addEventListener("click", () => {
      confirmar(`Borrar ${esc(c.icono + " " + c.nombre)}`, `Se borrará la categoría con sus ${c.items.length} productos (los que estén también en otra categoría se quedan allí).`, "Borrar", () => {
        guardarDeshacer(); datos.categorias = datos.categorias.filter(x => x !== c);
        guardar(); if (vista === c.id) volver(); else pintar(); toast("Categoría borrada", true);
      });
    });
    f.onsubmit = ev => {
      ev.preventDefault();
      const nombre = f.nombre.value.trim(); if (!nombre) return;
      const icono = f.icono.value.trim() || "🫙";
      if (nueva) { datos.categorias.push({ id: uid(), nombre, icono, color: COLORES[datos.categorias.length % COLORES.length], grupos: [], items: [] }); toast(`${icono} ${nombre} creada`); }
      else Object.assign(c, { nombre, icono });
      guardar(); cerrar(); pintar();
    };
  });
}

function editarGrupo(c, g) {
  const nueva = !g;
  abrir(`<h2>${nueva ? "Nueva subcategoría en " + esc(c.nombre) : "Editar subcategoría"}</h2>
    <label class="campo">Nombre<input name="nombre" required value="${esc(g?.nombre || "")}" placeholder="Ej.: Lácteos" autocomplete="off"></label>
    ${selectorIcono(g?.icono || "📁")}
    <div class="botones">
      ${nueva ? `<button type="button" class="btn" data-x>Cancelar</button>` : `<button type="button" class="btn peligro" data-del>🗑️ Quitar</button>`}
      <button class="btn pri">${nueva ? "Crear" : "Guardar"}</button></div>
    ${nueva ? `<p data-st="font-size:.85rem">Después añade productos con «＋ Añadir a…» o mueve los que ya tienes desde su editor.</p>` : ""}`, f => {
    montarIcono(f);
    if (nueva) setTimeout(() => f.nombre.focus(), 50);
    f.querySelector("[data-x]")?.addEventListener("click", cerrar);
    f.querySelector("[data-del]")?.addEventListener("click", () => {
      const n = c.items.filter(e => e.grupo === g.id).length;
      confirmar(`Quitar ${esc((g.icono || "") + " " + g.nombre)}`, n ? `¿Qué hago con sus ${n} productos?` : "La subcategoría está vacía.", n ? "Borrarlos también" : "Quitar", () => {
        guardarDeshacer(); c.items = c.items.filter(e => e.grupo !== g.id); c.grupos = c.grupos.filter(x => x !== g);
        guardar(); pintar(); toast("Subcategoría borrada", true);
      });
      if (n) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn pri"; b.textContent = "Dejarlos sueltos";
        b.onclick = () => { cerrar(); guardarDeshacer(); c.items.forEach(e => { if (e.grupo === g.id) e.grupo = ""; }); c.grupos = c.grupos.filter(x => x !== g); guardar(); pintar(); toast("Subcategoría quitada; los productos siguen en " + c.nombre, true); };
        form.querySelector(".botones").prepend(b);
      }
    });
    f.onsubmit = ev => {
      ev.preventDefault();
      const nombre = f.nombre.value.trim(); if (!nombre) return;
      const icono = f.icono.value.trim() || "📁";
      if (nueva) { c.grupos.push({ id: uid(), nombre, icono }); toast(`${icono} ${nombre} creada`); }
      else Object.assign(g, { nombre, icono });
      guardar(); cerrar(); pintar();
    };
  });
}

function menuCategoria(c) {
  const k = cuenta(prodsDe(c.items));
  abrir(`<h2>${esc(c.icono + " " + c.nombre)}</h2>
    <div class="menu-list">
      <button type="button" data-m="repaso"><span>⚡</span>Repaso rápido de esta categoría</button>
      <button type="button" data-m="todo"><span>✅</span>Lo tengo todo</button>
      <button type="button" data-m="nada"><span>↩️</span>Desmarcar todo (revisar esta categoría)</button>
      ${k.omit ? `<button type="button" data-m="recuperar"><span>🔁</span>Volver a incluir lo que no hacía falta (${k.omit})</button>` : ""}
      <button type="button" data-m="add"><span>➕</span>Añadir un producto</button>
      <button type="button" data-m="grupo"><span>📁</span>Nueva subcategoría</button>
      <button type="button" data-m="edit"><span>✏️</span>Cambiar nombre o icono</button>
    </div>
    <button type="button" class="btn" data-x>Cerrar</button>`, f => {
    f.querySelector("[data-x]").onclick = cerrar;
    f.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
      const m = b.dataset.m;
      if (m === "todo" || m === "nada" || m === "recuperar") {
        guardarDeshacer(); const antes = todoListo(), catAntes = cuenta(prodsDe(c.items));
        prodsDe(c.items).forEach(p => {
          if (m === "todo") { if (!p.omitido) p.tengo = true; }
          else if (m === "nada") { p.tengo = false; p.omitido = false; }
          else p.omitido = false;
        });
        guardar(); cerrar(); pintar();
        if (m === "todo" && !antes && todoListo()) fiesta();
        else if (m === "todo" && catAntes.falta > 0) { celebrarCategoria(c); toast(`${c.icono} ${c.nombre}: no falta nada`, true); }
        else toast(m === "todo" ? `${c.icono} ${c.nombre}: no falta nada` : m === "nada" ? "Categoría lista para revisar" : "Productos recuperados", true);
      } else if (m === "repaso") { cerrar(); empezarRepaso(c); }
      else if (m === "add") editarItem(c, null);
      else if (m === "grupo") editarGrupo(c, null);
      else editarCategoria(c);
    });
  });
}

// ---------- 🛒 Lista de la compra ----------
function textoLista(modo) {   // modo: "whatsapp" | "gemini"
  const grupos = paraComprar();
  const linea = (p, emojis) => lineaTexto(p, emojis && !p.extra);
  if (modo === "gemini") {
    const items = grupos.flatMap(x => x.ps);
    return (ui.promptGemini || "").trim() + "\n" + items.map(p => "- " + linea(p, false)).join("\n");
  }
  const hoy = new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  let s = `🛒 *Lista de la compra* (${hoy})\n`;
  if (ui.listaAgrupar) grupos.forEach(({ c, ps }) => { s += `\n*${ui.listaEmojis ? c.icono + " " : ""}${c.nombre}*\n` + ps.map(p => "• " + linea(p, ui.listaEmojis)).join("\n") + "\n"; });
  else s += "\n" + grupos.flatMap(x => x.ps).map(p => "• " + linea(p, ui.listaEmojis)).join("\n");
  return s.trim();
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
  const ta = document.createElement("textarea");
  ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
  (hoja.open ? form : document.body).appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
  ta.remove(); return ok;
}
async function compartirTexto(t, titulo) {
  if (navigator.share) {
    try { await navigator.share({ text: t, title: titulo }); return true; }
    catch (e) { if (e && e.name === "AbortError") return true; }
  }
  return false;
}

function listaCompra() {
  const recien = new Set();   // lo que marcas aquí sigue visible (tachado) hasta cerrar
  const pintarLista = f => {
    const grupos = paraComprar(recien);
    const quedan = grupos.flatMap(x => x.ps).filter(p => !p.tengo).length;
    f.querySelector("[data-cuenta]").textContent = quedan
      ? `${quedan} ${quedan === 1 ? "cosa" : "cosas"} para comprar. Si ya tienes alguna, tócala y se quita.`
      : "No falta nada: la despensa está completa. 🎉";
    f.querySelector(".compra-lista").innerHTML = grupos.length ? grupos.map(({ c, ps }) =>
      `<h3 data-st="--c:${esc(c.color)}">${esc(c.icono + " " + c.nombre)}</h3>` + ps.map(p =>
        `<button type="button" class="cp${p.tengo ? " hecho" : ""}" ${p.extra ? `data-ex="${esc(p.id)}"` : `data-p="${esc(p.id)}"`}>
          <span class="cp-box">${p.tengo ? "✓" : ""}</span><span class="cp-ico">${esc(p.icono)}</span>
          <span class="cp-txt"><span>${esc(p.nombre)}${p.importante ? " ⭐" : ""} ${pillCant(p.cantidad, "it-cant")}</span>${p.nota ? `<small>📝 ${esc(p.nota)}</small>` : ""}${p.extra ? `<small>Solo para esta compra · toca para quitar</small>` : ""}</span></button>`).join("")
    ).join("") : `<div class="cat-lista-vacia"><b>🎉</b>No hay nada que comprar.</div>`;
    f.querySelectorAll(".compra-btns button").forEach(b => b.disabled = !quedan);
  };
  abrir(`<h2>🛒 Lista de la compra</h2>
    <p data-cuenta></p>
    <button type="button" class="btn-super" data-super><span>🛍️</span><span><strong>Estoy en el súper</strong><small>Lista grande para ir tachando lo que coges</small></span></button>
    <div class="chips opciones">
      <button type="button" class="chip" data-op="listaAgrupar" aria-pressed="${ui.listaAgrupar}">📂 Por categorías</button>
      <button type="button" class="chip" data-op="listaEmojis" aria-pressed="${ui.listaEmojis}">😀 Con emojis</button>
    </div>
    <div class="compra-lista"></div>
    <div class="fila-extra"><input name="extra" placeholder="➕ Añadir algo solo para esta compra" autocomplete="off" enterkeyhint="done"><button type="button" class="btn pri" data-add-extra>Añadir</button></div>
    <div class="compra-btns">
      <button type="button" data-x="copiar" class="b-copiar"><span>📋</span>Copiar</button>
      <button type="button" data-x="whatsapp" class="b-wa"><span>💬</span>WhatsApp</button>
      <button type="button" data-x="gemini" class="b-gemini"><span>✨</span>Para Gemini</button>
      <button type="button" data-x="compartir" class="b-compartir"><span>📤</span>Compartir…</button>
    </div>
    <button type="button" class="btn" data-keep>📥 Pegar una lista de Google Keep o WhatsApp</button>
    <details class="ver-texto"><summary>Ver el texto que se envía</summary><pre data-texto></pre></details>
    <button type="button" class="btn" data-cerrar>Cerrar</button>`, f => {
    pintarLista(f);
    const det = f.querySelector(".ver-texto");
    const verTexto = () => { if (det.open) f.querySelector("[data-texto]").textContent = textoLista("whatsapp"); };
    det.addEventListener("toggle", verTexto);
    f.querySelector("[data-cerrar]").onclick = cerrar;
    f.querySelector("[data-super]").onclick = () => { cerrar(); abrirSuper(); };
    f.querySelector("[data-keep]").onclick = () => importarLista();
    const addExtra = () => {
      const t = f.extra.value.trim(); if (!t) return;
      const { nombre, cantidad } = partirLinea(t);
      const p = buscarProducto(nombre);
      if (p) { p.tengo = false; p.omitido = false; if (cantidad) p.cantidad = cantidad; toast(`${p.icono} ${p.nombre} está en tu despensa: lo he marcado como que falta`); }
      else datos.extras.push({ id: uid(), nombre: mayus(nombre), cantidad, carro: false });
      f.extra.value = ""; guardar(); pintar(); pintarLista(f); verTexto();
    };
    f.querySelector("[data-add-extra]").onclick = addExtra;
    f.extra.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addExtra(); } });
    f.querySelector(".compra-lista").addEventListener("click", ev => {
      const ex = ev.target.closest("[data-ex]");
      if (ex) {
        guardarDeshacer(); const x = datos.extras.find(y => y.id === ex.dataset.ex);
        datos.extras = datos.extras.filter(y => y !== x); guardar(); pintar(); pintarLista(f); verTexto();
        toast(`«${x.nombre}» quitado`, true); return;
      }
      const b = ev.target.closest("[data-p]"); if (!b) return;
      const p = prod(b.dataset.p);
      p.tengo = !p.tengo; if (p.tengo) { p.omitido = false; recien.add(p.id); }
      guardar(); pintar(); pintarLista(f); verTexto();
      if (navigator.vibrate) navigator.vibrate(12);
    });
    f.querySelectorAll("[data-op]").forEach(b => b.onclick = () => {
      ui[b.dataset.op] = !ui[b.dataset.op]; guardarUi();
      b.setAttribute("aria-pressed", ui[b.dataset.op]); verTexto();
    });
    f.querySelector(".compra-btns").addEventListener("click", async ev => {
      const b = ev.target.closest("[data-x]"); if (!b) return;
      const x = b.dataset.x;
      if (x === "copiar") { toast(await copiarTexto(textoLista("whatsapp")) ? "📋 Lista copiada. Pégala donde quieras" : "No se ha podido copiar"); }
      else if (x === "whatsapp") { window.open("https://wa.me/?text=" + encodeURIComponent(textoLista("whatsapp")), "_blank", "noopener,noreferrer"); }
      else if (x === "compartir") { if (!(await compartirTexto(textoLista("whatsapp"), "Lista de la compra"))) toast(await copiarTexto(textoLista("whatsapp")) ? "📋 Este navegador no comparte; la he copiado" : "No se ha podido compartir"); }
      else if (x === "gemini") {
        const t = textoLista("gemini");
        const copiado = await copiarTexto(t);
        if (!(await compartirTexto(t, "Lista de la compra"))) {
          toast(copiado ? "📋 Copiado. Pégalo en Gemini" : "No se ha podido copiar");
          window.open("https://gemini.google.com/app", "_blank", "noopener,noreferrer");
        } else if (copiado) toast("📋 También lo he copiado, por si prefieres pegarlo");
      }
    });
  }, "hoja-alta");
}

// ---------- 🔍 Buscador ----------
let busqueda = "";
function coincide(p, q) {
  const k = clave(p.nombre), kq = clave(q);
  return k.includes(kq) || singular(k).includes(singular(kq)) || clave(p.nota).includes(kq);
}
function pintarBusqueda() {
  const q = busqueda.trim();
  const res = todos().filter(p => coincide(p, q))
    .sort((a, b) => (clave(b.nombre).startsWith(clave(q)) - clave(a.nombre).startsWith(clave(q))) || a.nombre.localeCompare(b.nombre, "es"));
  const exacto = res.some(p => clave(p.nombre) === clave(q));
  let html = `<div class="panel" data-st="--c:var(--accent)"><ul class="items">`;
  html += res.map(p => {
    const donde = dondeEsta(p.id);
    return `<li class="wrap"><div class="item res${p.tengo ? " tengo" : ""}${p.omitido ? " omitido" : ""}" data-a="bItem" data-p="${esc(p.id)}" data-st="--c:${esc(donde[0]?.color || "var(--accent)")}">
      <span class="it-ico">${esc(p.icono)}</span>
      <span class="it-txt"><div class="it-name">${esc(p.nombre)}${p.importante ? '<span class="star">⭐</span>' : ""}</div>
        ${p.cantidad || p.nota ? `<div class="pills">${pillCant(p.cantidad, "it-cant")}${p.nota ? `<span class="it-note">📝 ${esc(p.nota)}</span>` : ""}</div>` : ""}
        <div class="it-link">${p.tengo ? "✓ Lo tienes" : p.omitido ? "🚫 No hace falta" : "🛒 Falta"} · ${esc(donde.map(x => x.icono + " " + x.nombre).join(", "))}</div></span>
      <button type="button" class="mv b-edit" data-a="bEdit" aria-label="Editar">✏️</button>
      <span class="check">${p.tengo ? "✓" : p.omitido ? "🚫" : ""}</span>
    </div></li>`;
  }).join("");
  html += `</ul>`;
  if (!res.length) html += `<div class="cat-lista-vacia"><b>🔍</b>No tienes «${esc(q)}» en la despensa.</div>`;
  if (!exacto) html += `<div class="busca-add">
      <button type="button" data-a="bExtra">📝 Añadir «${esc(q)}» solo a esta compra</button>
      <button type="button" data-a="bCrear">📦 Crear «${esc(q)}» en la despensa</button></div>`;
  html += `</div><p class="pista">Toca para marcar si lo tienes · ✏️ para cambiarlo</p>`;
  $("#lista").innerHTML = html;
  $("#vacio").hidden = true;
}
function clicBusqueda(a, el) {
  const q = busqueda.trim();
  if (a === "bItem") {
    const p = prod(el.dataset.p);
    if (p.omitido) p.omitido = false; else p.tengo = !p.tengo;
    guardar(); pintar(); if (navigator.vibrate) navigator.vibrate(12);
    toast(`${p.icono} ${p.nombre}: ${p.tengo ? "lo tienes" : "a la lista de la compra"}`);
    return true;
  }
  if (a === "bEdit") {
    const pid = el.closest("[data-p]").dataset.p, c = dondeEsta(pid)[0];
    editarItem(c, c.items.find(e => e.p === pid)); return true;
  }
  if (a === "bExtra") {
    const { nombre, cantidad } = partirLinea(q);
    datos.extras.push({ id: uid(), nombre: mayus(nombre), cantidad, carro: false }); guardar();
    limpiarBusqueda(); toast(`📝 «${nombre}» añadido a la lista de la compra`); return true;
  }
  if (a === "bCrear") { const n = q.charAt(0).toUpperCase() + q.slice(1); limpiarBusqueda(); editarItem(datos.categorias[0], null, "", n); return true; }
  if (a === "accion") {
    const x = el.dataset.x;
    if (x === "repaso") empezarRepaso(null); else if (x === "super") abrirSuper(); else importarLista();
    return true;
  }
  return false;
}
function limpiarBusqueda() { busqueda = ""; $("#buscar").value = ""; $("#barra").classList.remove("con-texto"); pintar(); }
$("#buscar").addEventListener("input", e => {
  busqueda = e.target.value; $("#barra").classList.toggle("con-texto", !!busqueda);
  if (vista) { vista = null; history.replaceState(null, "", location.pathname); }
  pintar();
});
$("#buscar").addEventListener("keydown", e => { if (e.key === "Escape") limpiarBusqueda(); if (e.key === "Enter") e.target.blur(); });
$("#barra").addEventListener("click", e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  if (el.dataset.a === "limpiar") limpiarBusqueda(); else clicBusqueda(el.dataset.a, el);
});

// ---------- Pantalla completa (repaso rápido y súper) ----------
let pantalla = null;      // null | "repaso" | "super"
let wakeLock = null;
function abrirPantalla(modo) {
  if (hoja.open) hoja.close();
  pantalla = modo;
  history.pushState({ pantalla: modo, cat: vista }, "", location.hash || location.pathname);
  const el = $("#pantalla"); el.hidden = false; el.className = "pantalla p-" + modo;
  document.body.classList.add("con-pantalla");
}
function cerrarPantalla() {
  pantalla = null;
  $("#pantalla").hidden = true; $("#pantalla").innerHTML = "";
  document.body.classList.remove("con-pantalla");
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  pintar();
}
const salirPantalla = () => { if (history.state && history.state.pantalla) history.back(); else cerrarPantalla(); };

// ---------- ⚡ Repaso rápido: desliza → lo tengo, ← falta ----------
let rp = null;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);
function empezarRepaso(c) {
  const ents = c ? ordenadas(c) : datos.categorias.flatMap(ordenadas);
  const ids = [...new Set(ents.map(e => e.p))].filter(id => prod(id));
  if (!ids.length) return toast("No hay productos que repasar");
  const pendientes = ids.filter(id => { const p = prod(id); return !p.tengo && !p.omitido; });
  const arrancar = lista => {
    rp = { ids: lista, i: 0, hist: [], titulo: c ? c.icono + " " + c.nombre : "Toda la casa" };
    abrirPantalla("repaso"); pintarRepaso();
  };
  if (pendientes.length && pendientes.length < ids.length) {
    abrir(`<h2>⚡ Repaso rápido</h2><p>${esc(c ? c.icono + " " + c.nombre : "Toda la casa")}: ¿qué quieres repasar?</p>
      <div class="menu-list">
        <button type="button" data-r="pend"><span>🆕</span>Solo lo que aún no he marcado (${pendientes.length})</button>
        <button type="button" data-r="todo"><span>🔁</span>Todo otra vez (${ids.length})</button>
      </div><button type="button" class="btn" data-x>Cancelar</button>`, f => {
      f.querySelector("[data-x]").onclick = cerrar;
      f.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { cerrar(); arrancar(b.dataset.r === "pend" ? pendientes : ids); });
    });
  } else arrancar(ids);
}
function tarjetaRepaso(p, clase) {
  const donde = dondeEsta(p.id);
  const estado = p.tengo ? '<span class="rp-estado si">Ahora: lo tienes</span>' : p.omitido ? '<span class="rp-estado no">Ahora: no hace falta</span>' : "";
  return `<div class="rp-card ${clase}" data-st="--c:${esc(donde[0]?.color || "var(--accent)")}">
    <span class="sello sello-si">LO TENGO ✓</span><span class="sello sello-no">FALTA 🛒</span>
    <span class="rp-cat">${esc(donde.map(x => x.icono + " " + x.nombre).join(" · "))}${donde.length > 1 ? " 🔗" : ""}</span>
    <span class="rp-ico">${esc(p.icono)}</span>
    <strong class="rp-nombre">${esc(p.nombre)}</strong>
    ${p.cantidad || p.nota ? `<div class="pills">${pillCant(p.cantidad, "it-cant")}${p.nota ? `<span class="it-note">📝 ${esc(p.nota)}</span>` : ""}</div>` : ""}
    ${estado}
  </div>`;
}
function pintarRepaso() {
  const el = $("#pantalla");
  const total = rp.ids.length, i = rp.i;
  const cab = `<div class="p-cab">
      <button class="p-btn" data-r="salir" aria-label="Cerrar">✕</button>
      <div class="p-tit"><strong>⚡ Repaso rápido</strong><small>${esc(rp.titulo)} · ${Math.min(i + 1, total)} de ${total}</small></div>
      <button class="p-btn" data-r="atras" ${rp.hist.length ? "" : "disabled"} aria-label="Deshacer el último">↶</button>
    </div>
    <div class="p-barra"><i data-st="width:${i / total * 100}%"></i></div>`;
  if (i >= total) {
    const t = cuenta(todos());
    const k = rp.hist.reduce((a, h) => (a[h.accion] = (a[h.accion] || 0) + 1, a), {});
    el.innerHTML = cab + `<div class="rp-fin">
      <span class="gran">${t.falta ? "📝" : "🎉"}</span><h2>¡Repaso terminado!</h2>
      <p>${plural(k.tengo || 0, "lo tienes", "los tienes")} · ${plural(k.falta || 0, "falta", "faltan")}${k.omitir ? ` · ${plural(k.omitir, "no hace falta", "no hacen falta")}` : ""}</p>
      <p>En la lista de la compra hay <b>${t.falta}</b> ${t.falta === 1 ? "cosa" : "cosas"}.</p>
      <button class="btn pri" data-r="lista">🛒 Ver la lista de la compra</button>
      <button class="btn" data-r="salir">Volver</button></div>`;
    return;
  }
  const p = prod(rp.ids[i]), sig = rp.ids[i + 1] && prod(rp.ids[i + 1]);
  el.innerHTML = cab + `<div class="rp-mesa">${sig ? tarjetaRepaso(sig, "detras") : ""}${tarjetaRepaso(p, "delante")}</div>
    <p class="rp-pista">Desliza → si lo tienes · ← si falta</p>
    <div class="rp-botones">
      <button class="rp-b no" data-r="falta"><span>🛒</span>Falta</button>
      <button class="rp-b omit" data-r="omitir"><span>🚫</span>No hace falta</button>
      <button class="rp-b si" data-r="tengo"><span>✓</span>Lo tengo</button>
    </div>`;
}
function decidirRepaso(accion, carta) {
  const p = prod(rp.ids[rp.i]);
  rp.hist.push({ id: p.id, accion, antes: { tengo: p.tengo, omitido: p.omitido } });
  if (accion === "tengo") { p.tengo = true; p.omitido = false; }
  else if (accion === "falta") { p.tengo = false; p.omitido = false; }
  else { p.omitido = true; p.tengo = false; }
  guardar();
  if (navigator.vibrate) navigator.vibrate(accion === "tengo" ? 15 : [10, 30, 10]);
  const c = carta || $("#pantalla .rp-card.delante");
  if (c) {
    c.style.transition = "transform .25s ease-in, opacity .25s";
    c.style.transform = accion === "tengo" ? "translateX(130%) rotate(18deg)" : accion === "falta" ? "translateX(-130%) rotate(-18deg)" : "translateY(-120%) scale(.8)";
    c.style.opacity = "0";
    if (accion !== "omitir") c.classList.add(accion === "tengo" ? "va-si" : "va-no");
  }
  rp.i++;
  setTimeout(pintarRepaso, 200);
}
$("#pantalla").addEventListener("click", e => {
  const b = e.target.closest("[data-r],[data-s]"); if (!b || b.disabled) return;
  const r = b.dataset.r;
  if (r === "salir") return salirPantalla();
  if (r === "lista") { salirPantalla(); setTimeout(listaCompra, 80); return; }
  if (r === "atras") {
    const h = rp.hist.pop(); if (!h) return;
    Object.assign(prod(h.id), h.antes); guardar(); rp.i = rp.ids.indexOf(h.id); pintarRepaso(); return;
  }
  if (r) return decidirRepaso(r);
  clicSuper(b);
});
// Arrastrar la tarjeta
let arr = null;
$("#pantalla").addEventListener("pointerdown", e => {
  if (pantalla !== "repaso") return;
  const c = e.target.closest(".rp-card.delante"); if (!c) return;
  arr = { c, x: e.clientX, y: e.clientY, dx: 0, t: Date.now() };
  c.style.transition = "none";
  try { c.setPointerCapture(e.pointerId); } catch (_) {}
});
$("#pantalla").addEventListener("pointermove", e => {
  if (!arr) return;
  arr.dx = e.clientX - arr.x;
  const dy = (e.clientY - arr.y) * .25;
  arr.c.style.transform = `translate(${arr.dx}px,${dy}px) rotate(${arr.dx / 18}deg)`;
  const f = Math.min(1, Math.abs(arr.dx) / 100);
  arr.c.style.setProperty("--si", arr.dx > 0 ? f : 0);
  arr.c.style.setProperty("--no", arr.dx < 0 ? f : 0);
});
const finArrastre = () => {
  if (!arr) return;
  const a = arr; arr = null;
  const rapido = Math.abs(a.dx) > 40 && Date.now() - a.t < 250;
  if (Math.abs(a.dx) > 100 || rapido) decidirRepaso(a.dx > 0 ? "tengo" : "falta", a.c);
  else { a.c.style.transition = "transform .25s cubic-bezier(.3,1.5,.5,1)"; a.c.style.transform = ""; a.c.style.setProperty("--si", 0); a.c.style.setProperty("--no", 0); }
};
$("#pantalla").addEventListener("pointerup", finArrastre);
$("#pantalla").addEventListener("pointercancel", finArrastre);
document.addEventListener("keydown", e => {
  if (pantalla !== "repaso" || hoja.open || !rp || rp.i >= rp.ids.length) return;
  if (e.key === "ArrowRight") decidirRepaso("tengo");
  else if (e.key === "ArrowLeft") decidirRepaso("falta");
  else if (e.key === "ArrowUp") decidirRepaso("omitir");
});

// ---------- 🛍️ En el súper ----------
async function abrirSuper() {
  const hay = paraComprar().flatMap(x => x.ps).length;
  if (!hay) return toast("🎉 No falta nada: no hay lista de la compra");
  abrirPantalla("super");
  pintarSuper();
  try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
}
document.addEventListener("visibilitychange", async () => {
  if (pantalla === "super" && document.visibilityState === "visible" && !wakeLock) {
    try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
  }
});
function pintarSuper() {
  const el = $("#pantalla");
  const scroll = el.querySelector(".sp-lista")?.scrollTop || 0;
  const grupos = paraComprar();
  const todosP = grupos.flatMap(x => x.ps);
  const enCarro = todosP.filter(p => p.carro), total = todosP.length;
  const fila = p => `<button type="button" class="sp-fila${p.carro ? " cogido" : ""}${p.importante ? " imp" : ""}" data-s="${p.extra ? "ex" : "p"}" data-id="${esc(p.id)}">
      <span class="sp-box">${p.carro ? "✓" : ""}</span><span class="sp-ico">${esc(p.icono)}</span>
      <span class="sp-txt"><span class="sp-nombre">${esc(p.nombre)}${p.importante ? " ⭐" : ""}</span>
        ${p.cantidad || p.nota ? `<span class="pills">${pillCant(p.cantidad, "it-cant")}${p.nota ? `<span class="it-note">📝 ${esc(p.nota)}</span>` : ""}</span>` : ""}</span>
    </button>`;
  let lista = "";
  if (ui.listaAgrupar) grupos.forEach(({ c, ps }) => {
    const pend = ps.filter(p => !p.carro); if (!pend.length) return;
    lista += `<h3 data-st="--c:${esc(c.color)}">${esc(c.icono + " " + c.nombre)}</h3>` + pend.map(fila).join("");
  });
  else lista += todosP.filter(p => !p.carro).map(fila).join("");
  if (enCarro.length < total && !lista) lista = "";
  if (enCarro.length === total) lista += `<div class="sp-todo"><b>🎉</b>¡Lo tienes todo en el carro!</div>`;
  if (enCarro.length) lista += `<h3 class="sp-h-carro">🛒 En el carro (${enCarro.length})</h3>` + enCarro.map(fila).join("");
  el.innerHTML = `<div class="p-cab">
      <button class="p-btn" data-r="salir" aria-label="Salir">✕</button>
      <div class="p-tit"><strong>🛍️ En el súper</strong><small>${enCarro.length} de ${total} en el carro</small></div>
      <button class="p-btn" data-s="agrupar" aria-label="Agrupar por categorías">${ui.listaAgrupar ? "📂" : "📃"}</button>
    </div>
    <div class="p-barra"><i data-st="width:${total ? enCarro.length / total * 100 : 0}%"></i></div>
    <div class="sp-lista">${lista}</div>
    <div class="sp-pie">
      <button class="btn pri sp-fin" data-s="terminar">✅ He terminado la compra</button>
    </div>`;
  el.querySelector(".sp-lista").scrollTop = scroll;
}
function clicSuper(b) {
  const s = b.dataset.s;
  if (s === "agrupar") { ui.listaAgrupar = !ui.listaAgrupar; guardarUi(); return pintarSuper(); }
  if (s === "p" || s === "ex") {
    const x = s === "p" ? prod(b.dataset.id) : datos.extras.find(y => y.id === b.dataset.id);
    x.carro = !x.carro; guardar();
    if (navigator.vibrate) navigator.vibrate(x.carro ? 15 : 8);
    b.classList.toggle("cogido", x.carro);
    setTimeout(pintarSuper, x.carro ? 260 : 0);
    return;
  }
  if (s === "terminar") {
    const ps = datos.productos.filter(p => p.carro && !p.tengo), ex = datos.extras.filter(x => x.carro);
    const cogidos = ps.length + ex.length;
    const faltan = paraComprar().flatMap(x => x.ps).length - cogidos;
    abrir(`<h2>✅ Terminar la compra</h2>
      <p>${cogidos ? `Lo que has cogido (${cogidos}) pasará a «lo tengo» en la despensa.` : "No has tachado nada todavía."}
      ${faltan > 0 ? ` Lo que no has encontrado (${faltan}) se queda en la lista de la compra.` : ""}</p>
      <div class="botones"><button type="button" class="btn" data-x>Seguir comprando</button>
      <button type="button" class="btn pri" data-ok ${cogidos ? "" : "disabled"}>Terminar</button></div>`, f => {
      f.querySelector("[data-x]").onclick = cerrar;
      f.querySelector("[data-ok]").onclick = () => {
        cerrar(); guardarDeshacer();
        const antes = todoListo();
        ps.forEach(p => { p.tengo = true; p.carro = false; p.omitido = false; });
        datos.extras = datos.extras.filter(x => !x.carro);
        guardar(); salirPantalla();
        setTimeout(() => { if (!antes && todoListo()) fiesta(); else toast(`🛒 Compra guardada: ${cogidos} ${cogidos === 1 ? "cosa" : "cosas"} ya en casa`, true); }, 150);
      };
    });
  }
}

// ---------- 📥 Pegar una lista (Google Keep, WhatsApp, notas…) ----------
// Quita plurales sencillos: cebollas → cebolla, limones → limon, yogures → yogur
const singular = k => k.split(" ").map(w =>
  w.length > 4 && /[lrndzj]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w).join(" ");
function distancia(a, b) {
  const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function buscarProducto(nombre) {
  const k = clave(nombre), ks = singular(k);
  if (!k) return null;
  const ps = todos();
  let p = ps.find(x => clave(x.nombre) === k) || ps.find(x => singular(clave(x.nombre)) === ks);
  if (p) return p;
  // Contiene: «leche desnatada» → Leche; «tomate» → Tomates pera (el más parecido)
  const cand = ps.filter(x => { const kx = singular(clave(x.nombre)); return ks.length >= 3 && kx.length >= 3 && (kx.includes(ks) || ks.includes(kx)); })
    .sort((a, b) => Math.abs(clave(a.nombre).length - k.length) - Math.abs(clave(b.nombre).length - k.length));
  if (cand.length) return cand[0];
  if (ks.length >= 5) { const c2 = ps.find(x => distancia(singular(clave(x.nombre)), ks) <= (ks.length > 8 ? 2 : 1)); if (c2) return c2; }
  return null;
}
const UNIDADES = "x|×|uds?\\.?|unidades?|kg|kilos?|g|gr|gramos|l|litros?|paquetes?|packs?|botes?|latas?|docenas?|bricks?|bolsas?|botellas?|cajas?|tarros?|barras?|mallas?";
function partirLinea(s) {
  let nombre = s.trim(), cantidad = "";
  let m = nombre.match(new RegExp(`^(\\d+(?:[.,]\\d+)?|media|medio|una?|dos|tres|cuatro|cinco|seis)\\s*(${UNIDADES})?\\.?\\s+(?:de\\s+)?(.+)$`, "i"));
  if (m && (m[2] || /^\d/.test(m[1]))) { cantidad = (m[1] + (m[2] ? " " + m[2] : "")).trim(); nombre = m[3]; }
  else {
    m = nombre.match(new RegExp(`^(.+?)\\s*(?:[x×]\\s*(\\d+(?:[.,]\\d+)?)|[-–:,]\\s*(\\d+(?:[.,]\\d+)?\\s*(?:${UNIDADES})?\\.?)|\\((\\d[^)]*)\\))\\s*$`, "i"));
    if (m) { nombre = m[1]; cantidad = (m[2] || m[3] || m[4] || "").trim(); }
  }
  if (/^x\s*\d/i.test(cantidad)) cantidad = cantidad.replace(/^x\s*/i, "");
  return { nombre: nombre.replace(/[.,;:]+$/, "").trim(), cantidad: /^x$/i.test(cantidad) ? "" : cantidad };
}
function analizarTexto(texto) {
  const filas = [];
  let marcadosDesde = false;
  const lineas = texto.split(/\r?\n/);
  const hayCasillas = lineas.some(l => /^\s*(\[[ xX✓✔]?\]|[☐☑☒✅✔✓⬜🔲]|-\s\[[ xX]\])/.test(l));
  lineas.forEach((raw, n) => {
    let s = raw.trim(); if (!s) return;
    if (/^\d*\s*(elementos?|artículos?) marcados?|^checked items|^\+?\s*\d+\s*(elementos?|artículos?) marcados?/i.test(s)) { marcadosDesde = true; return; }
    let marcado = marcadosDesde;
    const m = s.match(/^(?:[-*]\s*)?(\[([ xX✓✔]?)\]|☐|☑️?|☒|✅|✔️?|✓|⬜|🔲)\s*/u);
    if (m) { marcado = !!(m[2] ? m[2].trim() : /[☑☒✅✔✓]/u.test(m[1])); s = s.slice(m[0].length); }
    s = s.replace(/^([-*•·–]|\d+[.)])\s+/, "").replace(/^\*(.+)\*$/, "$1").replace(/^[\p{Extended_Pictographic}️‍\s]+/u, "").replace(/~/g, "").trim();
    if (!s) return;
    const { nombre, cantidad } = partirLinea(s);
    const k = clave(nombre);
    const titulo = /lista de la compra|^compra$|^comprar$/.test(k) || /:$/.test(s) || datos.categorias.some(c => clave(c.nombre) === k) || k === "otras cosas"
      || (n === lineas.findIndex(l => l.trim()) && hayCasillas && !m);
    const p = titulo ? null : buscarProducto(nombre);
    filas.push({ texto: s, nombre, cantidad, marcado, p, ignorar: titulo });
  });
  return filas;
}
function importarLista(textoInicial = "") {
  abrir(`<h2>📥 Pegar una lista</h2>
    <p>Pega una lista de Google Keep, WhatsApp o una nota. Lo que esté sin tachar se marca como <b>que falta</b>; lo tachado, como <b>ya comprado</b>.</p>
    <details class="ver-texto"><summary>¿Cómo copio la lista de Keep?</summary>
      <p class="ayuda-keep">Lo más cómodo: en Keep abre la lista, pulsa <b>⋮</b> (abajo a la derecha) › <b>Enviar</b> › <b>Enviar a otras aplicaciones</b> y elige <b>Mi despensa</b> (aparece si la tienes instalada). Se abre aquí con la lista ya pegada.<br>
      Si no aparece, en ese mismo menú elige <b>Copiar</b> (o mantén pulsado el texto de la nota › <b>Seleccionar todo</b> › <b>Copiar</b>) y luego pulsa aquí «📋 Pegar».</p></details>
    <textarea name="texto" rows="6" placeholder="☐ Leche&#10;☐ 6 huevos&#10;☑ Pan de molde&#10;Detergente x2">${esc(textoInicial)}</textarea>
    <div class="botones">
      <button type="button" class="btn" data-pegar>📋 Pegar</button>
      <button type="button" class="btn pri" data-analizar>🔎 Analizar</button>
    </div>
    <div data-res></div>`, f => {
    const res = f.querySelector("[data-res]");
    f.querySelector("[data-pegar]").onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (t) { f.texto.value = t; analizar(); } else toast("El portapapeles está vacío"); }
      catch (e) { f.texto.focus(); toast("Mantén pulsado el cuadro y elige «Pegar»"); }
    };
    const opciones = sel => `<option value="__extra">📝 Otra cosa (solo esta compra)</option><option value="__no">🙈 Ignorar esta línea</option>` +
      datos.categorias.map(c => {
        const ps = prodsDe(c.items).filter(p => dondeEsta(p.id)[0] === c);
        return ps.length ? `<optgroup label="${esc(c.icono + " " + c.nombre)}">${ps.map(p => `<option value="${esc(p.id)}" ${sel === p.id ? "selected" : ""}>${esc(p.icono + " " + p.nombre)}</option>`).join("")}</optgroup>` : "";
      }).join("");
    let filas = [];
    const analizar = () => {
      filas = analizarTexto(f.texto.value);
      if (!filas.length) { res.innerHTML = ""; return toast("No he encontrado ninguna línea"); }
      const enc = filas.filter(x => x.p).length, nuevas = filas.filter(x => !x.p && !x.ignorar).length;
      res.innerHTML = `<p class="imp-resumen">He reconocido <b>${enc}</b> de ${filas.length} líneas${nuevas ? `; <b>${nuevas}</b> no están en la despensa (irán como «otras cosas» si no eliges un producto)` : ""}. Revisa y cambia lo que haga falta:</p>
        <div class="imp-lista">${filas.map((x, i) => `<div class="imp-fila${x.ignorar ? " ignorada" : x.p ? "" : " nueva"}" data-i="${i}">
          <div class="imp-orig">${x.marcado ? "☑" : "☐"} «${esc(x.texto)}»${x.cantidad ? ` <span class="it-cant">${esc(fmtCant(x.cantidad))}</span>` : ""}</div>
          <div class="imp-sel"><select data-dest>${opciones(x.ignorar ? "__no" : x.p ? x.p.id : "__extra").replace(x.ignorar ? 'value="__no"' : "", x.ignorar ? 'value="__no" selected' : "")}</select>
          <select data-estado><option value="falta" ${x.marcado ? "" : "selected"}>🛒 Falta</option><option value="tengo" ${x.marcado ? "selected" : ""}>✓ Ya comprado</option></select></div>
        </div>`).join("")}</div>
        <label class="toggle"><span>Todo lo demás de la despensa, marcarlo como «lo tengo»<br><small data-st="font-weight:400;color:var(--muted)">Úsalo si la lista pegada es toda tu lista de la compra</small></span><input type="checkbox" name="resto"></label>
        <button type="button" class="btn pri" data-aplicar>✅ Aplicar a la despensa</button>`;
      res.querySelectorAll(".imp-fila").forEach(div => {
        const d = div.querySelector("[data-dest]");
        d.onchange = () => { div.classList.toggle("ignorada", d.value === "__no"); div.classList.toggle("nueva", d.value === "__extra"); };
      });
      res.querySelector("[data-aplicar]").onclick = aplicar;
      res.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const aplicar = () => {
      guardarDeshacer();
      const tocados = new Set(); let nFalta = 0, nTengo = 0, nExtra = 0;
      res.querySelectorAll(".imp-fila").forEach(div => {
        const x = filas[+div.dataset.i], dest = div.querySelector("[data-dest]").value, est = div.querySelector("[data-estado]").value;
        if (dest === "__no") return;
        if (dest === "__extra") {
          if (est === "falta" && !datos.extras.some(y => clave(y.nombre) === clave(x.nombre))) { datos.extras.push({ id: uid(), nombre: x.nombre.charAt(0).toUpperCase() + x.nombre.slice(1), cantidad: x.cantidad, carro: false }); nExtra++; }
          return;
        }
        const p = prod(dest); tocados.add(p.id);
        if (est === "falta") { p.tengo = false; p.omitido = false; nFalta++; } else { p.tengo = true; p.omitido = false; p.carro = false; nTengo++; }
        if (x.cantidad) p.cantidad = x.cantidad;
      });
      if (f.resto?.checked) todos().forEach(p => { if (!tocados.has(p.id) && !p.omitido) p.tengo = true; });
      guardar(); pintar(); cerrar();
      toast(`📥 ${nFalta} faltan · ${nTengo} ya comprados${nExtra ? ` · ${nExtra} otras cosas` : ""}`, true);
    };
    f.querySelector("[data-analizar]").onclick = analizar;
    if (textoInicial) analizar(); else setTimeout(() => f.texto.focus(), 60);
  }, "hoja-alta");
}

function ajustes() {
  abrir(`<h2>⚙️ Ajustes</h2>
    <label class="toggle"><span>Ocultar lo que ya tengo<br><small data-st="font-weight:400;color:var(--muted)">También lo que no hace falta y las categorías completas</small></span>
      <input type="checkbox" name="ocultar" ${ui.ocultar ? "checked" : ""}></label>
    <label class="campo">Ver los productos en
      <select name="articulos">
        <option value="rejilla" ${ui.articulos !== "lista" ? "selected" : ""}>Rejilla (caben más; mantén pulsado para «no hace falta»)</option>
        <option value="lista" ${ui.articulos === "lista" ? "selected" : ""}>Lista (desliza para «lo tengo» o «no hace falta»)</option>
      </select></label>
    <label class="campo">Aspecto
      <select name="tema">
        <option value="auto" ${ui.tema === "auto" ? "selected" : ""}>🌗 Automático (como el móvil)</option>
        <option value="claro" ${ui.tema === "claro" ? "selected" : ""}>☀️ Claro</option>
        <option value="oscuro" ${ui.tema === "oscuro" ? "selected" : ""}>🌙 Oscuro</option>
      </select></label>
    <label class="campo">Frase que va delante de la lista al mandarla a Gemini
      <input name="prompt" value="${esc(ui.promptGemini)}" autocomplete="off"></label>
    <label class="toggle"><span>🎉 Celebrar cuando no falte nada</span>
      <input type="checkbox" name="fiesta" ${ui.fiesta ? "checked" : ""}></label>
    <div class="campo">Copia de seguridad
      <small data-st="font-weight:400">${ui.ultimaCopia ? "Última copia: " + new Date(ui.ultimaCopia).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }) : "Todavía no has guardado ninguna copia."} Guarda la lista en un archivo para no perderla si cambias de móvil o borras datos.</small></div>
    <div class="botones">
      <button type="button" class="btn" data-copia="guardar">💾 Guardar copia</button>
      <button type="button" class="btn" data-copia="cargar">📥 Cargar copia</button>
    </div>
    <button type="button" class="btn" data-x>Cerrar</button>`, f => {
    f.tema.onchange = () => { ui.tema = f.tema.value; guardarUi(); aplicarTema(); };
    f.fiesta.onchange = () => { ui.fiesta = f.fiesta.checked; guardarUi(); if (ui.fiesta) fiesta(true); };
    f.prompt.onchange = () => { ui.promptGemini = f.prompt.value.trim() || "Añade estos productos a mi lista de la compra:"; guardarUi(); };
    f.querySelector('[data-copia=guardar]').onclick = () => { cerrar(); exportar(); };
    f.querySelector('[data-copia=cargar]').onclick = () => { cerrar(); $("#fileImport").click(); };
    f.ocultar.onchange = () => { ui.ocultar = f.ocultar.checked; guardarUi(); pintar(); };
    f.articulos.onchange = () => { ui.articulos = f.articulos.value; guardarUi(); pintar(); };
    f.querySelector("[data-x]").onclick = cerrar;
  });
}

function menuGeneral() {
  abrir(`<h2>🫙 Opciones</h2>
    <div class="menu-list">
      <button type="button" data-m="compra"><span>🛒</span>Lista de la compra</button>
      <button type="button" data-m="repaso"><span>⚡</span>Repaso rápido</button>
      <button type="button" data-m="super"><span>🛍️</span>Modo «en el súper»</button>
      <button type="button" data-m="keep"><span>📥</span>Pegar una lista (Google Keep, WhatsApp…)</button>
      <button type="button" data-m="revisar"><span>🔄</span>Nueva revisión (desmarcar todo)</button>
      <button type="button" data-m="ajustes"><span>⚙️</span>Ajustes y copia de seguridad</button>
      <button type="button" data-m="nuevaCat"><span>➕</span>Nueva categoría</button>
      <button type="button" data-m="editarCats"><span>✏️</span>Cambiar, ordenar o borrar categorías</button>
      <button type="button" data-m="original" class="peligro"><span>♻️</span>Restaurar la lista original</button>
    </div>
    <button type="button" class="btn" data-x>Cerrar</button>`, f => {
    f.querySelector("[data-x]").onclick = cerrar;
    f.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
      const m = b.dataset.m;
      if (m === "nuevaCat") return editarCategoria(null);
      if (m === "ajustes") return ajustes();
      if (m === "compra") return listaCompra();
      if (m === "revisar") return reiniciar();
      if (m === "keep") return importarLista();
      cerrar();
      if (m === "repaso") return empezarRepaso(null);
      if (m === "super") return abrirSuper();
      cerrar();
      if (m === "editarCats") { if (vista) volver(); editando = true; pintar(); toast("Toca una categoría para cambiarla"); }
      if (m === "original") confirmar("♻️ Restaurar la lista original", "Se perderán los productos y categorías que hayas añadido o cambiado.", "Restaurar", () => {
        guardarDeshacer(); datos = desdeOriginal(); guardar(); pintar(); toast("Lista original restaurada", true);
      });
    });
  });
}

async function exportar() {
  const nombre = `despensa-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
  ui.ultimaCopia = Date.now(); guardarUi();
  try {
    const file = new File([blob], nombre, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Copia de Mi despensa" });
      toast("💾 Copia guardada"); return;
    }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast("💾 Copia descargada");
}
$("#fileImport").addEventListener("change", async e => {
  const file = e.target.files[0]; e.target.value = ""; if (!file) return;
  if (file.size > 5 * 1024 * 1024) return toast("Ese archivo es demasiado grande para ser una copia de la despensa");
  try {
    const d = limpiarDatos(JSON.parse(await file.text()));   // nunca se usa la copia tal cual
    if (!d || !d.categorias.length) throw 0;
    confirmar("📥 Cargar copia", `La copia tiene ${d.categorias.length} categorías y ${d.productos.length} productos. Sustituirá lo que tienes ahora.`, "Cargar", () => {
      guardarDeshacer(); datos = d; guardar(); vista = null; pintar(); toast("Copia cargada", true);
    }, false);
  } catch { toast("Ese archivo no es una copia de la despensa"); }
});

// ---------- Avisos ----------
function guardarDeshacer() { deshacer = copia(); }
let tTimer;
function toast(msg, conDeshacer = false) {
  const t = $("#toast");
  t.innerHTML = esc(msg) + (conDeshacer && deshacer ? ' <button type="button">Deshacer</button>' : "");
  const b = t.querySelector("button");
  if (b) b.onclick = () => { datos = deshacer; deshacer = null; guardar(); pintar(); t.classList.remove("show"); };
  t.classList.add("show");
  clearTimeout(tTimer); tTimer = setTimeout(() => t.classList.remove("show"), conDeshacer ? 5000 : 2400);
}
function confeti(n, simbolos) {
  const f = $("#fiesta"), col = ["#fbbf24", "#dc2626", "#65a30d", "#ea580c", "#f472b6", "#0d9488"];
  f.innerHTML = Array.from({ length: n }, (_, i) => {
    const izq = Math.random() * 100, ret = Math.random() * .9, dur = 2.2 + Math.random() * 1.4;
    return i % 2 && simbolos
      ? `<i data-st="left:${izq}%;animation-delay:${ret}s;animation-duration:${dur}s">${simbolos[i % simbolos.length]}</i>`
      : `<i class="conf" data-st="left:${izq}%;background:${col[i % col.length]};animation-delay:${ret}s;animation-duration:${dur}s"></i>`;
  }).join("");
  clearTimeout(confeti.t); confeti.t = setTimeout(() => f.innerHTML = "", 4200);
}
function celebrarCategoria(c) {
  if (!ui.fiesta) { toast(`${c.icono} ${c.nombre}: no falta nada`); return; }
  document.querySelector(".cele-cat")?.remove();
  const d = document.createElement("div");
  d.className = "cele-cat";
  d.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const a = i / 12 * Math.PI * 2, r = 90 + Math.random() * 40;
    return `<span class="chispa" data-st="--dx:${Math.cos(a) * r}px;--dy:${Math.sin(a) * r}px">${i % 3 ? "✨" : esc(c.icono)}</span>`;
  }).join("") + `<span class="gran">${esc(c.icono)}</span><span class="txt">¡${esc(c.nombre)} al completo!</span>`;
  document.body.appendChild(d);
  if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
  setTimeout(() => d.classList.add("fuera"), 1700);
  setTimeout(() => d.remove(), 2200);
}
function fiesta(prueba = false) {
  if (!ui.fiesta) { toast("¡No falta nada en casa! 🎉"); return; }
  confeti(60, ["🎉", "🥕", "🧀", "🫙", "⭐", "🍅"]);
  if (navigator.vibrate) navigator.vibrate([30, 60, 30, 60, 80]);
  document.querySelector(".cele-total")?.remove();
  const t = cuenta(todos());
  const d = document.createElement("div");
  d.className = "cele-total";
  d.innerHTML = `<div class="caja"><span class="gran">🫙</span><h2>${prueba ? "¡Así se celebra!" : "¡Despensa completa!"}</h2>
    <p>${prueba ? "Esto verás cuando no falte nada." : `Tienes los ${t.n} productos. Esta vez no hace falta ir a la compra.`}</p>
    <button type="button" class="btn pri">¡Genial!</button></div>`;
  const quitar = () => { d.remove(); };
  d.addEventListener("click", quitar);
  document.body.appendChild(d);
  setTimeout(quitar, 7000);
}
function aplicarTema() {
  if (ui.tema === "claro" || ui.tema === "oscuro") document.documentElement.dataset.tema = ui.tema;
  else delete document.documentElement.dataset.tema;
  const oscuro = ui.tema === "oscuro" || (ui.tema !== "claro" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector("meta[name=theme-color]").content = oscuro ? "#3b1509" : "#9a3412";
}

datos = cargar();
aplicarTema();
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", aplicarTema);
// Si se abre con #categoría (p. ej. al recargar), entra en ella.
const inicial = location.hash.slice(1);
if (inicial && cat(inicial)) { vista = inicial; history.replaceState(null, "", location.pathname); history.pushState({ cat: inicial }, "", "#" + inicial); }
pintar();
// Atajos del icono (?abrir=…) y listas compartidas desde Keep u otra app (?text=…)
(() => {
  const q = new URLSearchParams(location.search);
  const abrirQ = q.get("abrir"), compartido = [q.get("title"), q.get("text")].filter(Boolean).join("\n");
  if (abrirQ || compartido) history.replaceState(null, "", location.pathname + location.hash);
  if (compartido) return importarLista(compartido);
  if (abrirQ === "compra") listaCompra();
  else if (abrirQ === "super") abrirSuper();
  else if (abrirQ === "repaso") empezarRepaso(null);
  else if (abrirQ === "buscar") setTimeout(() => $("#buscar").focus(), 100);
  else if (abrirQ === "pegar") importarLista();
})();

// Funcionamiento sin conexión (service worker propio, solo guarda archivos de esta app)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
