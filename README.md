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
- Funciona sin conexión. Los datos se guardan solo en el móvil (localStorage).

## Archivos
- `index.html`, `estilos.css`, `app.js`: la app.
- `lista.js`: la lista inicial (sacada de Workflowy). Solo se usa la primera vez o al restaurar.
- `atajos/`: iconos de los atajos.
- `sw.js`: funcionamiento sin conexión. Si cambias archivos, sube el número de `CACHE`.
