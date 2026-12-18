'use strict';
/* Se carga antes que nada (en <head>).
   1) Protección contra que la app se abra dentro de otra web (clickjacking): GitHub Pages no permite
      enviar la cabecera frame-ancestors, así que si la página está dentro de un marco se oculta
      y se intenta abrir fuera.
   2) Aplica el tema claro u oscuro antes de pintar (lee solo su propia clave, despensa_ui). */
if (window.top !== window.self) {
  document.documentElement.style.display = 'none';
  try { window.top.location.replace(window.self.location.href); } catch (e) { /* bloqueado por el navegador: la página sigue oculta */ }
} else {
  try {
    var t = JSON.parse(localStorage.getItem('despensa_ui') || '{}');
    t = t && t.tema;
    if (t === 'claro' || t === 'oscuro') document.documentElement.dataset.tema = t;
  } catch (e) {}
}
