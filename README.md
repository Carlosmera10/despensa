# 🫙 Mi despensa

App para el móvil para repasar lo que hay en la despensa y la nevera. **Marcas lo que tienes; lo que queda sin marcar es la lista de la compra.**

**Abrir e instalar:** https://carlosmera10.github.io/despensa/
En Chrome (Android): menú ⋮ → *Añadir a pantalla de inicio* / *Instalar app*. En Safari (iPhone): Compartir → *Añadir a pantalla de inicio*.

## Qué hace
- **Inicio en tarros**: cada categoría es un tarro que se va llenando según lo que tienes, con un globo 🛒 que dice cuántas cosas faltan.
- Dentro de una categoría: **toca lo que tienes**; **mantén pulsado** si esta vez no hace falta comprarlo (no va a la lista).
- **Productos compartidos**: si un producto está en varias categorías (p. ej. *Huevos* en Comida y Cena, *Queso de Burgos* en Desayuno y Cena) es el mismo: al marcarlo en una se marca en todas. Llevan un 🔗.
  - Al añadir un producto con un nombre que ya existe, se enlaza solo.
  - En el editor del producto, **«Aparece en»** permite ponerlo o quitarlo de varias categorías a la vez.
- **🛒 Lista de la compra** (botón del carrito, arriba, o el botón grande del inicio):
  - Lista sin repetidos, por categorías o seguida, con o sin emojis.
  - **📋 Copiar**, **💬 WhatsApp**, **✨ Para Gemini** (la lista sin emojis y con una frase delante para que la añada a tu lista; la frase se cambia en Ajustes) y **📤 Compartir…**
  - Si ya tienes algo de la lista, tócalo y se quita.
- **🔍 Buscador** en el inicio: escribe y marca un producto sin buscar su categoría. Si no existe, puedes añadirlo solo a esta compra o crearlo en la despensa.
- **⚡ Repaso rápido**: los productos salen uno a uno a pantalla completa. Desliza → si lo tienes, ← si falta, o usa los botones (también «No hace falta»). ↶ deshace el último. Se puede hacer de toda la casa o de una categoría (⋯ de la categoría).
- **🛍️ En el súper**: lista grande para ir tachando lo que coges (va bajando a «En el carro»). La pantalla no se apaga. Al pulsar **He terminado la compra**, lo cogido pasa a «lo tengo» y lo que no encontraste sigue en la lista.
- **📥 Pegar lista** (Google Keep, WhatsApp, notas): reconoce los productos aunque estén en plural, sin tildes o con cantidad («6 huevos», «Tomates x3»). Lo sin tachar se marca como que falta y lo tachado como comprado. Lo que no está en la despensa va a «Otras cosas». Desde Keep también puedes usar **Enviar › Mi despensa** si la app está instalada.
- **Cantidades**: cada producto puede llevar una cantidad («6», «2 docenas», «1 kg»), que se ve en azul como las notas y va en el texto de la lista.
- **Otras cosas**: añade a la lista algo que no está en la despensa, solo para esta compra.
- **Atajos del icono**: mantén pulsado el icono de la app para ir directo a Lista de la compra, En el súper, Repaso rápido o Pegar una lista.
- **🔄 Revisar** desmarca todo para empezar una revisión nueva (con opción de deshacer).
- Subcategorías plegables (como en Workflowy), modo edición (✏️), vista en rejilla o en lista, modo oscuro, celebraciones y copia de seguridad en ⋯ › Ajustes.
- Funciona sin conexión. Los datos se guardan solo en el móvil (localStorage). Ver «Seguridad».

## Seguridad
Todas las apps de `carlosmera10.github.io` comparten el almacenamiento del navegador, así que esta app está hecha para no poder leer ni filtrar los datos de las demás (por ejemplo, el token de Habitica de Hábitos o la contraseña de Vacaciones).

- **Solo usa lo suyo**: guarda y lee únicamente `despensa_v1` (la lista) y `despensa_ui` (preferencias) en localStorage. No usa IndexedDB ni recorre las claves de otras apps.
- **No se conecta a nada**: no hay servidor ni sincronización. Solo abre WhatsApp (`wa.me`, con el texto de la lista) o Gemini cuando pulsas esos botones; se abren aparte (`noopener`) y no pueden tocar la app.
- **Sin código de otras webs**: ni CDN, ni Google Fonts, ni librerías. La política de seguridad (CSP, en `index.html`) solo deja ejecutar `tema.js`, `lista.js` y `app.js`; no permite scripts ni estilos escritos dentro de la página. No se usan huellas SHA-256, así que no hay que actualizar nada al cambiar los scripts.
- **Textos de fuera, siempre como texto**: lo que escribes, las listas pegadas o compartidas desde Keep, la dirección y las copias de seguridad se muestran escapados. Las copias (y lo guardado) se reconstruyen campo a campo antes de usarse: solo textos, sí/no, identificadores sencillos y colores `#rrggbb`.
- **No se puede abrir dentro de otra web** (protección contra *clickjacking* en `tema.js`, porque GitHub Pages no permite la cabecera `frame-ancestors`).
- **Service worker propio**: caché `despensa-vN`, solo con archivos de la carpeta `/despensa/` y sin lo que va detrás de `?` (el texto de una lista compartida no se guarda en la caché ni se manda a GitHub cuando la app ya está instalada).
- **Sin secretos**: no hay tokens ni contraseñas en el código, en el historial ni en las copias. No hay exportación a CSV/Excel (la copia es JSON y la lista es texto).
- **Prueba automática**: `tests/security_test.py` se ejecuta sola en cada cambio (pestaña *Actions* › *Prueba de seguridad*; también con *Run workflow*). Deja en el navegador un token de Habitica y una contraseña de Vacaciones **falsos** y comprueba que la app no los lee, no los muestra y no los envía; prueba copias y textos maliciosos, el iframe, el uso sin conexión y el uso normal.
  - A mano: `pip install playwright && python -m playwright install chromium && python tests/security_test.py`

## Archivos
- `index.html`, `estilos.css`, `app.js`: la app.
- `tema.js`: se carga primero; aplica el tema y protege contra que la app se abra dentro de otra web.
- `lista.js`: la lista inicial (sacada de Workflowy). Solo se usa la primera vez o al restaurar.
- `atajos/`: iconos de los atajos.
- `sw.js`: funcionamiento sin conexión. Si cambias archivos, sube el número de `CACHE`.
- `tests/security_test.py` y `.github/workflows/seguridad.yml`: prueba de seguridad automática.
