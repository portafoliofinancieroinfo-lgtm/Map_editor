# Map_editor

Un catálogo visual local y prototipo interactivo, al estilo de Figma o Penpot, para tu app: reúne tus tokens, componentes y **pantallas navegables con clics** en un mismo lugar. Comparas todo en modo claro, oscuro y estilos propuestos, navegas entre módulos, cambias tamaños de pantalla, ajustas estilos visualmente y copias la lista de cambios para llevarla al código.

Es solo HTML, CSS, JavaScript y Python estándar. Funciona abriendo un archivo (`file://`), sin servidor, sin dependencias y sin IA; ni el motor ni `mapa.py` usan la red. Si `motor/mapa.json` define `url_app`, `Abrir mapa.exe` muestra la app en vivo y, si está apagada, las pantallas recreadas.

La idea es una **simbiosis**: la app anfitriona se adapta un poco al mapa y el mapa se adapta a la app.

## Inicio rápido

Necesitas Python 3.8 o superior y un navegador.

```
git clone https://github.com/portafoliofinancieroinfo-lgtm/Map_editor.git
cd Map_editor
python Plantilla/motor/mapa.py instalar RUTA_PROYECTO
```

Para abrir el mapa ya instalado en tu proyecto, haz doble clic en `RUTA_PROYECTO/Map_editor/Abrir mapa.exe` (o ejecuta `python RUTA_PROYECTO/Map_editor/motor/mapa.py abrir`).

Para probar la demo sin tocar tu app, haz doble clic en `Abrir demo.exe` (en Windows) o ejecuta:

```
python Plantilla/motor/mapa.py instalar Ejemplo
python Ejemplo/Map_editor/motor/mapa.py abrir
```

> **Convención para proyectos anfitriones y agentes de IA:** `Map_editor` es un proyecto externo, por lo que al instalarlo en otro proyecto la carpeta se llama **`Map_editor/`** por defecto (conservando dentro únicamente `Abrir mapa.exe`, `motor/`, `objetos/` y `pantallas/`).

Si necesitas otra ruta, `instalar` acepta `--carpeta`:

```
python Plantilla/motor/mapa.py instalar RUTA_PROYECTO --carpeta docs/Map_editor
```

La carpeta debe quedar dentro del proyecto. Si ya existe, tiene contenido y no es un mapa (no hay `motor/mapa.json`), la instalación se cancela sin tocar nada.

## El día a día

Desde la raíz de tu proyecto:

| Comando | Qué hace |
| --- | --- |
| `python Map_editor/motor/mapa.py` | `actualizar`, `validar` y `cambios`, con un resumen |
| `python Map_editor/motor/mapa.py actualizar` | Detecta tokens y componentes, regenera `auto-*.js` y enlaza CSS, objetos y pantallas en `motor/index.html`. También genera `motor/compartidos.js` (con la clave `"galeria"` de `mapa.json`, `{"piezas": [...], "apps": {app: url}}`, Grupos muestra esas piezas reales en vez del dibujo): qué archivos de interfaz comparten las apps (carpetas con `package.json`) y quién usa cada uno |
| `python Map_editor/motor/mapa.py validar` | Revisa `objetos/*.js` y `pantallas/*.js`. Sale con 1 si hay errores; un `origen` inexistente es solo un aviso |
| `python Map_editor/motor/mapa.py cambios` | Lista archivos de interfaz nuevos, modificados o borrados y los objetos/pantallas afectados. Sale con 0 sin cambios y 1 con cambios |
| `python Map_editor/motor/mapa.py revisado` | Da por vistos los cambios: guarda la foto actual en `motor/estado.json` |
| `python Map_editor/motor/mapa.py indice [filtro]` | Consulta al instante el índice de rutas de front, backend Go (`archivo:línea`), dependencias y esquemas SQL (`motor/relaciones.js`) sin re-escanear el repositorio |
| `python Map_editor/motor/mapa.py paridad` | Compara entre apps el modo de Tailwind (con/sin preflight), `revert-layer`, selectores globales de elementos, fuentes cargadas y `@diseno/Ui/*` asimétricos |
| `python Map_editor/motor/mapa.py duplicados` | Detecta componentes con mismo nombre y pares de archivos entre apps con estructura JSX similar (`>= 50%`) |
| `python Map_editor/motor/mapa.py css-muerto` | Lista IDs y clases definidos en `.css` propios de cada app que no se usan en su código ni en carpetas compartidas |
| `python Map_editor/motor/mapa.py usos <componente>` | Muestra qué apps importan un componente compartido y las ocurrencias de la etiqueta HTML cruda (`<label>`, `<button>`, etc.) |
| `python Map_editor/motor/mapa.py verificar` | Ejecuta `npm run build` de cada app, `go test ./...` de cada back Go, `actualizar` y `validar` con resumen de estado por paso |
| `python Map_editor/motor/mapa.py abrir` | Abre el mapa en el navegador |

Si un comando no puede ejecutarse (por ejemplo, falta un marcador en `motor/index.html`), muestra `ERROR` y sale con 2.

## Usar el visor: vista App y vista Catálogo

1. **Alterna entre `App` y `Catálogo`.**
   - **`App`** muestra la recreación interactiva completa de tu aplicación: entra a los módulos haciendo clic en el menú lateral o en botones, cambia de pestañas, prueba estados (con datos / vacío) y abre diálogos modales. Puedes probarla en **Escritorio**, **Tablet** o **Móvil**.
   - **`Grupos`** muestra completas las piezas que comparten varias apps en columnas lado a lado: todas y las que usa cada app. Los datos salen de `python motor/mapa.py actualizar`.
   - **`Catálogo`** muestra el lienzo infinito con todos tus objetos y variantes lado a lado. La rueda acerca y aleja; arrastra el fondo (o espacio y arrastrar) para desplazarte; **Ajustar** encuadra todo.
2. **Compara estilos y temas.** Elige un estilo en el selector (`Actual`, `A`, `B`) y cambia entre modo claro y oscuro: tanto el catálogo como la app completa reaccionan al instante usando las variables CSS.
3. **Inspecciona y prueba cambios.** El **clic izquierdo** usa la app (y suelta la selección); el **clic derecho** elige un elemento para editarlo o comentarlo. Edita en el inspector su color, fondo, borde, radio o tamaño de letra. Vaciar el campo quita la edición. Cada edición vale para ese estilo y tema, y **no modifica ningún archivo**.
4. **Comenta.** Puedes dejar comentarios en un objeto, una pantalla, un diálogo o un elemento concreto.
5. **Copia.** **Copiar cambios** genera un texto que empieza por `CAMBIOS MAPA <proyecto>`, con todas las ediciones y comentarios (tanto de catálogo como de pantallas) y su archivo de origen.
6. **Aplica.** Lleva esos cambios al código (a mano o con un agente) y actualiza el `html` correspondiente.

Las ediciones y comentarios se guardan en el `localStorage` del navegador, con la clave `map-editor-v1:<proyecto>`. No viajan a otros equipos, y borrar los datos del navegador los elimina: copia lo que quieras conservar.

### Inspección, accesibilidad, comentarios y atajos

Al seleccionar un elemento, el inspector muestra su relleno, margen y separación, qué variables CSS coinciden con su color, fondo y borde, y un botón **Copiar CSS**. También calcula el contraste WCAG AA del texto (no es posible sobre imágenes o degradados) y avisa si un control no tiene nombre accesible. Cada elemento comentado lleva un marcador numerado (solo los del estilo y tema activos); la lista **Todos los comentarios**, abajo a la derecha, los muestra todos y, al pulsar uno, cambia a su estilo y tema y navega hasta él. Atajos: `C` comentar, `?` ayuda, `Ctrl+clic derecho` para añadir al grupo; no actúan mientras escribe en un campo.

Arrastra con el botón derecho (o con el izquierdo desde el margen que rodea la app): el recuadro agrupa los elementos que queden enteros dentro.

### App real en modo lectura

Con `url_app`, la vista App usa tu aplicación real. **De fábrica es de solo lectura:** solo pasan las consultas (GET) y los POST listados en `lectura_permite` (normalmente entrar y salir). Para permitir guardar: `"solo_lectura": false`. El bloqueo solo aplica a lo que pasa por el mapa.

Si la app está apagada, `Abrir mapa.exe` puede encenderla sin ventana:

```
"encender": { "env": { "SIN_VENTANA": "1" }, "procesos": [["bin/miapp.exe"]] },
"lectura_permite": ["/api/entrar", "/api/salir"]
```

El ejecutable debe estar dentro del proyecto.

**Modo desarrollador** (botón de la barra) muestra, para lo elegido, su archivo del front, el origen JSX/componente React (vía `data-origen`/`data-source` o React Fiber en dev), el componente compartido, lo que importa y las rutas del back con archivo y línea (`motor/relaciones.js`, que genera `actualizar`; las rutas de la app en vivo se asocian a archivos con `"rutas_app": [["/prefijo/", "ruta/Inicio.tsx"]]`). **Copiar contexto para IA** lo deja listo para pegar (y **Copiar cambios** incluye también `origen JSX` / `componente React` en cada `#n`). En el panel también se edita el **texto** de un elemento, y las pantallas de `pantallas/` se abren desde **Pantallas propuestas** aunque la app esté encendida.

Al abrir, `Abrir mapa.exe` ejecuta `mapa.py actualizar` (necesita Python en el PATH; sin él abre con los datos anteriores). Si `mapa.json` define galerías, cada una se rearma con `npm run galeria` solo cuando cambió su app o algo de `"galeria": {"fuentes": [...]}`.

## La simbiosis

### Lo que tu app hace por el mapa

- **Tokens como variables CSS.** Define colores, radios y fuentes como propiedades personalizadas. El mapa detecta los `.css` que tengan tres o más y los carga, así que sus fichas y pantallas usan tus valores.
- **Tema por atributo.** El mapa pone `data-theme="light"` o `data-theme="dark"` en `<html>`, y además la clase `dark` cuando es oscuro.
- **Un componente por archivo.** La detección crea una ficha por archivo (`.jsx`, `.tsx`, `.vue`, `.svelte`, `.html`) y los cambios se rastrean por archivo.
- **Sin grupos compartidos huérfanos ni catálogos sueltos.** Todo objeto del **Catálogo** va dentro de un grupo (`MAPA.modulo`), cada pieza en **Grupos** (`motor/compartidos.js`) debe usarse en al menos 1 app, y las webs independientes que no comparten UI con las apps van en `"ignorar"` de `motor/mapa.json`.
- **`cambios` antes de cada commit.** Sirve como freno en un hook o en CI. Cuando hayas puesto el mapa al día, ejecuta `python Map_editor/motor/mapa.py revisado` e incluye `Map_editor/motor/estado.json` en el commit.

### Lo que el mapa hace por tu app

- **Autodetección.** Encuentra tokens y componentes ignorando `node_modules`, `dist`, `build`, `out`, `.next`, `vendor`, `.git`, entornos virtuales, carpetas ocultas, enlaces simbólicos y su propia carpeta. Si no tienes pantallas propias en `pantallas/`, genera `pantallas/auto-00-app.js` con un resumen navegable.
- **`motor/mapa.json`.** Ajusta `proyecto`, `raiz` (siempre relativa a `Map_editor/`), `tokens`, `ignorar` (patrones `fnmatch`) y opcionalmente `url_app`.
- **Modo App real en vivo (`url_app`).** Si tu aplicación corre en local (por ejemplo `"url_app": "http://127.0.0.1:8080"` en `motor/mapa.json`), `Abrir mapa.exe` levanta un proxy local mismo-origen que carga **tu aplicación real** dentro de la vista **App**: navegas módulos, formularios, tablas y APIs reales mientras pruebas los estilos `Actual / A / B` y claro/oscuro en vivo, inspeccionas elementos y copias los cambios en CSS/componentes. Si `url_app` está en `null` o ausente, `Abrir mapa.exe` abre el modo estático (`file://`).
- **Módulos y pantallas propias.** Lo que escribas en `objetos/` y `pantallas/` (salvo `auto-*.js`) es tuyo y nunca se sobrescribe.
- **Estilos propuestos.** Las opciones del selector `#selEstilo` de `motor/index.html` definen los estilos válidos. `motor/estilos.css` trae dos ejemplos, A y B, que redefinen variables dentro de `.marco`. Solo afectan al catálogo y a las recreaciones: con la app real el selector se oculta y únicamente cambia el modo claro u oscuro.

## Cómo está construido

### 1. Contratos de datos (`objetos/` y `pantallas/`)

Todo usa archivos `.js` con comentarios opcionales y una llamada `MAPA.*(...)` con **JSON estricto** (sin servidor ni Node, funciona directo en `file://`).

- **Objetos (`objetos/*.js`):** `MAPA.modulo({ "id", "nombre", "objetos": [{ "id", "nombre", "origen?", "apps?", "nota?", "variantes": [{ "nombre", "html" }] }] })`.
- **Marco de la app (`pantallas/00-app.js`):** `MAPA.app({ "nombre?", "inicio?", "marco" })` con `data-slot="pantalla"` donde se dibuja el módulo activo.
- **Pantallas (`pantallas/*.js`):** `MAPA.pantalla({ "id", "nombre", "grupo?", "origen?", "nota?", "html", "dialogos?": [{ "id", "nombre", "html" }] })`.

#### Interactividad visual declarativa (sin JS en el HTML)

En `pantallas/*.js`, el motor habilita navegación e interacciones puramente visuales mediante atributos `data-*`:

| Atributo | Qué hace al hacer clic |
| --- | --- |
| `data-ir="id"` | Cambia a la pantalla `id` y marca el botón como `.activo` |
| `data-dialogo="id"` | Abre el diálogo `id` sobre la app |
| `data-cerrar="true"` | Cierra el diálogo abierto |
| `data-tab="k"` / `data-panel="k"` | Cambia pestañas dentro de un contenedor `data-tab-grupo="..."` |
| `data-estado="k"` / `data-si-estado="k"` | Cambia entre estados visuales (ej. con datos / vacío) dentro de `data-estado-grupo="..."` |
| `data-toggle="clase"` | Alterna una clase CSS en el propio botón o en `data-objetivo="#id"` |

En `html` no se admite `<script>`, atributos `on...=`, `javascript:`, recursos remotos (`http`, `https` o `//` en `src`, `href` o `url()`), `<iframe>`, `<object>`, `<embed>`, `<meta>`, `<noscript>`, `<noembed>`, `<noframes>`, `<xmp>` ni `<plaintext>`. `motor/index.html` añade además una política CSP que bloquea manejadores `on...=`.

### 2. El instalador y actualizaciones

`Plantilla/motor/mapa.py` es un solo archivo. Reinstalar es la forma de actualizar el motor sin perder tus módulos, pantallas ni estilos:

```
python Plantilla/motor/mapa.py instalar RUTA_PROYECTO
```

Reemplaza `Abrir mapa.exe`, `motor/lienzo.js`, `motor/lienzo.css`, `motor/mapa.py` y `motor/AGENTES.md`. Conserva los demás archivos existentes, incluido `motor/index.html`, y actualiza los bloques `<!-- MAPA:CSS -->`, `<!-- MAPA:OBJETOS -->` y `<!-- MAPA:PANTALLAS -->`.

## Pruebas

Desde la raíz de este repositorio:

```
python -m unittest discover Pruebas
```

Trabajan sobre una copia temporal de `Ejemplo/`. Si `node` está en el `PATH`, comprueban además la sintaxis del motor y la carga de módulos y pantallas; si no, esas pruebas se omiten.

## Estructura del repositorio

```
Abrir demo.exe   instala el mapa en Ejemplo/Map_editor/ y abre la demo interactiva
Ejemplo/         app anfitriona inventada para probar
Lanzador/        código fuente Go de Abrir demo.exe y Plantilla/Abrir mapa.exe
Plantilla/       lo que se instala en tu proyecto (Abrir mapa.exe, motor/, objetos/, pantallas/)
Pruebas/         pruebas automáticas
```

## Licencia

[MIT](LICENSE). Si quieres otra para tu copia, edita `LICENSE`, teniendo en cuenta que la MIT pide conservar el aviso original en las copias del código.
