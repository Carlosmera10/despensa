// Mi despensa: todo se guarda en este móvil (localStorage).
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
    p = { id: uid(), nombre, icono: icono || "🛒", nota: nota || "", importante: !!imp, tengo: false, omitido: false };
    d.productos.push(p);
  }
  return p;
}
function desdeOriginal() {
  const d = { version: 1, productos: [], categorias: [] };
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
function normalizar(d) {
  d.productos = d.productos || [];
  d.productos.forEach(p => { p.nota = p.nota || ""; p.icono = p.icono || "🛒"; p.tengo = !!p.tengo; p.omitido = !!p.omitido; p.importante = !!p.importante; });
  d.categorias.forEach((c, i) => {
    c.grupos = c.grupos || []; c.items = c.items || []; c.color = c.color || COLORES[i % COLORES.length];
    c.items.forEach(e => { e.grupo = e.grupo || ""; });
  });
}
function cargar() {
  try { const u = JSON.parse(localStorage.getItem(CLAVE_UI)); if (u) ui = { ...ui, ...u }; } catch (e) {}
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE));
    if (d && Array.isArray(d.categorias) && Array.isArray(d.productos)) { normalizar(d); return d; }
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
        <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
        <div class="total-txt"><strong>Tienes ${t.d} de ${t.n}</strong><span>${sub}</span></div>
        <button class="reset-btn" data-a="reiniciar">🔄 Revisar</button>
      </div>
      <div class="mini-bar solo-mini"><i style="width:${pct}%"></i></div>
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
      <div class="mini-bar"><i style="width:${p}%"></i></div>
      ${banner}`;
  }
  $("#top").innerHTML = html;
}

function pintarInicio() {
  const cats = datos.categorias;
  const visibles = [], completas = [];
  cats.forEach((c, i) => {
    const k = cuenta(prodsDe(c.items));
    if (ui.ocultar && !editando && k.n > 0 && k.falta === 0) completas.push(c); else visibles.push([c, i, k]);
  });
  let html = `<div class="rejilla">` + visibles.map(([c, i, k]) => {
    const pct = k.n ? Math.round(k.d / k.n * 100) : 0, completa = k.n > 0 && k.falta === 0;
    return `<button class="tile${completa ? " completa" : ""}" data-c="${c.id}" data-a="abrir" style="--c:${c.color};--p:${pct}">
      <span class="tapa"></span>
      <span class="vidrio"><span class="relleno"></span></span>
      ${!editando && k.falta && !completa ? `<span class="falta" title="Para la compra">🛒 ${k.falta}</span>` : ""}
      <span class="mvs"><span class="mv" role="button" data-a="catIzq" ${i === 0 ? 'aria-disabled="true" style="opacity:.3"' : ""}>◀</span>
        <span class="mv" role="button" data-a="catDer" ${i === cats.length - 1 ? 'aria-disabled="true" style="opacity:.3"' : ""}>▶</span></span>
      <span class="etiqueta">${esc(c.icono)}</span>
      <strong>${esc(c.nombre)}</strong>
      <small>${editando ? "✏️ Toca para editar" : k.n === 0 ? "Vacía" : completa ? "✓ No falta nada" : `Tienes ${k.d} de ${k.n}`}</small>
    </button>`;
  }).join("") + (editando ? `<button class="tile tile-nueva" data-a="nuevaCat" style="--c:var(--accent);--p:0"><span class="tapa"></span><span class="etiqueta">＋</span><strong>Nueva categoría</strong><small>Toca para crearla</small></button>` : "") + `</div>`;
  if (completas.length) {
    html += `<div class="completas">✓ Al completo:` + completas.map(c =>
      `<button data-c="${c.id}" data-a="abrir">${esc(c.icono + " " + c.nombre)}</button>`).join("") + `</div>`;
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
    <li class="celda" data-i="${e.id}">
      <div class="item card${p.tengo ? " tengo" : ""}${p.omitido ? " omitido" : ""}${p.importante ? " imp" : ""}" data-a="item">
        ${p.importante ? '<span class="c-star">⭐</span>' : ""}
        ${otras.length ? `<span class="c-link" title="También en ${esc(otras.map(x => x.nombre).join(", "))}">🔗</span>` : ""}
        <span class="c-check">${p.tengo ? "✓" : p.omitido ? "🚫" : ""}</span>
        <span class="c-ico">${esc(p.icono || "🛒")}</span>
        <span class="c-name">${esc(p.nombre)}</span>
        ${p.omitido ? '<span class="c-omit">No hace falta</span>' : ""}${p.nota ? `<span class="c-note">📝 ${esc(p.nota)}</span>` : ""}
        <span class="mover">
          <button class="mv" data-a="itUp" aria-label="Mover antes" ${primero ? "disabled" : ""}>◀</button>
          <button class="mv" data-a="itDown" aria-label="Mover después" ${ultimo ? "disabled" : ""}>▶</button></span>
      </div>
    </li>`;
}

function filaItem(e, p, c, primero, ultimo) {
  const otras = otrasCats(p, c);
  return `
    <li class="wrap${e.grupo ? " en-grupo" : ""}" data-i="${e.id}">
      <div class="sw-bg"><span class="l">✓ Lo tengo</span><span class="r">No hace falta 🚫</span></div>
      <div class="item${p.tengo ? " tengo" : ""}${p.omitido ? " omitido" : ""}${p.importante ? " imp" : ""}" data-a="item">
        <span class="it-ico">${esc(p.icono || "🛒")}</span>
        <span class="it-txt"><div class="it-name">${esc(p.nombre)}${p.importante ? '<span class="star">⭐</span>' : ""}</div>
          ${p.omitido ? '<div class="it-omit">Esta vez no hace falta</div>' : ""}${p.nota ? `<div class="it-note">📝 ${esc(p.nota)}</div>` : ""}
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
  let html = `<div class="panel${rej ? " panel-rejilla" : ""}" style="--c:${c.color}"><ul class="items${rej ? " rejilla-items" : ""}">`;
  secciones.forEach(({ g, items }) => {
    const vis = items.filter(visible);
    if (g) {
      if (!vis.length && !editando) return;
      const k = cuenta(prodsDe(items)), cerrado = g.cerrado && !editando;
      const lleno = k.n > 0 && k.falta === 0;
      html += `<li class="grupo${cerrado ? " cerrado" : ""}${lleno ? " completo" : ""}" data-g="${g.id}" data-a="grupo">
        <span class="g-ico">${esc(g.icono || "📁")}</span>
        <span class="g-txt"><strong>${esc(g.nombre)}</strong><small>${lleno ? `✓ No falta nada · ${k.d} de ${k.n}` : `Tienes ${k.d} de ${k.n} · faltan ${k.falta}`}</small></span>
        ${editando ? '<span class="g-edit">✏️</span>' : '<span class="g-chev">▼</span>'}</li>`;
      if (cerrado) return;
    }
    html += vis.map((e, ii) => pinta(e, prod(e.p), c, ii === 0, ii === vis.length - 1)).join("");
    if (g && editando) html += `<li class="ancho"><button class="add-item add-grupo" data-a="addItem" data-g="${g.id}">＋ Añadir a ${esc(g.nombre)}</button></li>`;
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
    ${ant ? `<button data-a="ir" data-id="${ant.id}">◀ <span>${esc(ant.icono + " " + ant.nombre)}</span></button>` : ""}
    ${sig ? `<button data-a="ir" data-id="${sig.id}"><span>${esc(sig.icono + " " + sig.nombre)}</span> ▶</button>` : `<button data-a="compra">🛒 <span>Lista de la compra</span></button>`}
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
    datos.productos.forEach(p => { p.tengo = false; p.omitido = false; });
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
    c.grupos.map(g => `<option value="${g.id}" ${g.id === actual ? "selected" : ""}>${esc((g.icono || "📁") + " " + g.nombre)}</option>`).join("") +
    `<option value="__nueva">＋ Nueva subcategoría…</option>`;
}
function chipsCategorias(marcadas) {
  return `<div class="chips">${datos.categorias.map(x =>
    `<button type="button" class="chip" data-cat="${x.id}" aria-pressed="${marcadas.includes(x.id)}">${esc(x.icono + " " + x.nombre)}</button>`).join("")}</div>`;
}

function editarItem(c, ent, grupoInicial = "") {
  const nuevo = !ent;
  const p = ent ? prod(ent.p) : null;
  const en = p ? dondeEsta(p.id).map(x => x.id) : [c.id];
  abrir(`<h2>${nuevo ? "Nuevo en " + esc(c.nombre) : "Editar producto"}</h2>
    <label class="campo">Nombre<input name="nombre" required value="${esc(p?.nombre || "")}" placeholder="Ej.: Aceite de oliva" autocomplete="off" list="productosDL"></label>
    <datalist id="productosDL">${datos.productos.map(x => `<option value="${esc(x.nombre)}">`).join("")}</datalist>
    <p class="aviso-enlace" data-enlace hidden></p>
    ${selectorIcono(p?.icono || "🛒")}
    <label class="campo">Nota (opcional)<input name="nota" value="${esc(p?.nota || "")}" placeholder="Ej.: sin lactosa, la de marca blanca" autocomplete="off"></label>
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
    if (nuevo) setTimeout(() => f.nombre.focus(), 50);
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
      const val = { nombre, icono: f.icono.value.trim() || "🛒", nota: f.nota.value.trim(), importante: f.imp.checked };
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
        if (!pr) { pr = { id: uid(), tengo: false, omitido: false, ...val }; datos.productos.push(pr); }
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
    ${nueva ? `<p style="font-size:.85rem">Después añade productos con «＋ Añadir a…» o mueve los que ya tienes desde su editor.</p>` : ""}`, f => {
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
      } else if (m === "add") editarItem(c, null);
      else if (m === "grupo") editarGrupo(c, null);
      else editarCategoria(c);
    });
  });
}

// ---------- 🛒 Lista de la compra ----------
function textoLista(modo) {   // modo: "whatsapp" | "gemini"
  const grupos = paraComprar();
  const linea = (p, emojis) => (emojis ? p.icono + " " : "") + p.nombre + (p.nota ? ` (${p.nota})` : "");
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
      ? `${quedan} ${quedan === 1 ? "producto" : "productos"} que no tienes. Si ya tienes alguno, tócalo y se quita.`
      : "No falta nada: la despensa está completa. 🎉";
    f.querySelector(".compra-lista").innerHTML = grupos.length ? grupos.map(({ c, ps }) =>
      `<h3 style="--c:${c.color}">${esc(c.icono + " " + c.nombre)}</h3>` + ps.map(p =>
        `<button type="button" class="cp${p.tengo ? " hecho" : ""}" data-p="${p.id}">
          <span class="cp-box">${p.tengo ? "✓" : ""}</span><span class="cp-ico">${esc(p.icono)}</span>
          <span class="cp-txt">${esc(p.nombre)}${p.importante ? " ⭐" : ""}${p.nota ? `<small>📝 ${esc(p.nota)}</small>` : ""}</span></button>`).join("")
    ).join("") : `<div class="cat-lista-vacia"><b>🎉</b>No hay nada que comprar.</div>`;
    f.querySelectorAll(".compra-btns button").forEach(b => b.disabled = !quedan);
  };
  abrir(`<h2>🛒 Lista de la compra</h2>
    <p data-cuenta></p>
    <div class="chips opciones">
      <button type="button" class="chip" data-op="listaAgrupar" aria-pressed="${ui.listaAgrupar}">📂 Por categorías</button>
      <button type="button" class="chip" data-op="listaEmojis" aria-pressed="${ui.listaEmojis}">😀 Con emojis</button>
    </div>
    <div class="compra-lista"></div>
    <div class="compra-btns">
      <button type="button" data-x="copiar" class="b-copiar"><span>📋</span>Copiar</button>
      <button type="button" data-x="whatsapp" class="b-wa"><span>💬</span>WhatsApp</button>
      <button type="button" data-x="gemini" class="b-gemini"><span>✨</span>Para Gemini</button>
      <button type="button" data-x="compartir" class="b-compartir"><span>📤</span>Compartir…</button>
    </div>
    <details class="ver-texto"><summary>Ver el texto que se envía</summary><pre data-texto></pre></details>
    <button type="button" class="btn" data-cerrar>Cerrar</button>`, f => {
    pintarLista(f);
    const det = f.querySelector(".ver-texto");
    const verTexto = () => { if (det.open) f.querySelector("[data-texto]").textContent = textoLista("whatsapp"); };
    det.addEventListener("toggle", verTexto);
    f.querySelector("[data-cerrar]").onclick = cerrar;
    f.querySelector(".compra-lista").addEventListener("click", ev => {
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
      else if (x === "whatsapp") { window.open("https://wa.me/?text=" + encodeURIComponent(textoLista("whatsapp")), "_blank"); }
      else if (x === "compartir") { if (!(await compartirTexto(textoLista("whatsapp"), "Lista de la compra"))) toast(await copiarTexto(textoLista("whatsapp")) ? "📋 Este navegador no comparte; la he copiado" : "No se ha podido compartir"); }
      else if (x === "gemini") {
        const t = textoLista("gemini");
        const copiado = await copiarTexto(t);
        // En el móvil abre el menú de compartir para elegir Gemini; si no, abre Gemini en la web
        if (!(await compartirTexto(t, "Lista de la compra"))) {
          toast(copiado ? "📋 Copiado. Pégalo en Gemini" : "No se ha podido copiar");
          window.open("https://gemini.google.com/app", "_blank");
        } else if (copiado) toast("📋 También lo he copiado, por si prefieres pegarlo");
      }
    });
  }, "hoja-alta");
}

function ajustes() {
  abrir(`<h2>⚙️ Ajustes</h2>
    <label class="toggle"><span>Ocultar lo que ya tengo<br><small style="font-weight:400;color:var(--muted)">También lo que no hace falta y las categorías completas</small></span>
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
      <small style="font-weight:400">${ui.ultimaCopia ? "Última copia: " + new Date(ui.ultimaCopia).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }) : "Todavía no has guardado ninguna copia."} Guarda la lista en un archivo para no perderla si cambias de móvil o borras datos.</small></div>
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
  try {
    const d = JSON.parse(await file.text());
    if (!d || !Array.isArray(d.categorias) || !Array.isArray(d.productos)) throw 0;
    normalizar(d);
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
      ? `<i style="left:${izq}%;animation-delay:${ret}s;animation-duration:${dur}s">${simbolos[i % simbolos.length]}</i>`
      : `<i class="conf" style="left:${izq}%;background:${col[i % col.length]};animation-delay:${ret}s;animation-duration:${dur}s"></i>`;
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
    return `<span class="chispa" style="--dx:${Math.cos(a) * r}px;--dy:${Math.sin(a) * r}px">${i % 3 ? "✨" : esc(c.icono)}</span>`;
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
