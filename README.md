# Map_editor

Un catálogo visual local y prototipo interactivo, al estilo de Figma o Penpot, para tu app: reúne tus tokens, componentes y **pantallas navegables con clics** en un mismo lugar. Comparas todo en modo claro, oscuro y estilos propuestos, navegas entre módulos, cambias tamaños de pantalla, ajustas estilos visualmente y copias la lista de cambios para llevarla al código.

Es solo HTML, CSS, JavaScript y Python estándar. Funciona abriendo un archivo (`file://`), sin servidor, sin dependencias y sin IA; ni el motor ni `mapa.py` usan la red.

La idea es una **simbiosis**: la app anfitriona se adapta un poco al mapa y el mapa se adapta a la app.

## Inicio rápido

Necesitas Python 3.8 o superior y un navegador.

```
git clone https://github.com/portafoliofinancieroinfo-lgtm/Map_editor.git
cd Map_editor
python Plantilla/mapa.py instalar RUTA_PROYECTO
python RUTA_PROYECTO/maps/mapa.py abrir
```

Para probar la demo sin tocar tu app, haz doble clic en `Abrir demo.bat` (en Windows) o ejecuta:

```
python Plantilla/mapa.py instalar Ejemplo
python Ejemplo/maps/mapa.py abrir
```

También puedes abrir `RUTA_PROYECTO/maps/index.html` con doble clic. En Windows está además `Abrir mapa.bat` dentro de `maps/`. Donde tu sistema use `python3`, usa `python3`.

`instalar` acepta `--carpeta` si no quieres usar `maps`:

```
python Plantilla/mapa.py instalar RUTA_PROYECTO --carpeta docs/mapa
```

La carpeta debe quedar dentro del proyecto. Si ya existe, tiene contenido y no es un mapa (no hay `mapa.json`), la instalación se cancela sin tocar nada.

## El día a día

Desde la raíz de tu proyecto:

| Comando | Qué hace |
| --- | --- |
| `python maps/mapa.py` | `actualizar`, `validar` y `cambios`, con un resumen |
| `python maps/mapa.py actualizar` | Detecta tokens y componentes, regenera `auto-*.js` y enlaza CSS, objetos y pantallas en `index.html` |
| `python maps/mapa.py validar` | Revisa `objetos/*.js` y `pantallas/*.js`. Sale con 1 si hay errores; un `origen` inexistente es solo un aviso |
| `python maps/mapa.py cambios` | Lista archivos de interfaz nuevos, modificados o borrados y los objetos/pantallas afectados. Sale con 0 sin cambios y 1 con cambios |
| `python maps/mapa.py revisado` | Da por vistos los cambios: guarda la foto actual en `estado.json` |
| `python maps/mapa.py abrir` | Abre el mapa en el navegador |

Si un comando no puede ejecutarse (por ejemplo, falta un marcador en `index.html`), muestra `ERROR` y sale con 2.

## Usar el visor: vista App y vista Catálogo

1. **Alterna entre `App` y `Catálogo`.**
   - **`App`** muestra la recreación interactiva completa de tu aplicación: entra a los módulos haciendo clic en el menú lateral o en botones, cambia de pestañas, prueba estados (con datos / vacío) y abre diálogos modales. Puedes probarla en **Escritorio**, **Tablet** o **Móvil**.
   - **`Catálogo`** muestra el lienzo infinito con todos tus objetos y variantes lado a lado. La rueda acerca y aleja; arrastra el fondo (o espacio y arrastrar) para desplazarte; **Ajustar** encuadra todo.
2. **Compara estilos y temas.** Elige un estilo en el selector (`Actual`, `A`, `B`) y cambia entre modo claro y oscuro: tanto el catálogo como la app completa reaccionan al instante usando las variables CSS.
3. **Inspecciona y prueba cambios.** En `App`, cambia de **Navegar** a **Inspeccionar** (o usa `Alt+clic` en cualquier momento); en `Catálogo`, haz clic sobre cualquier elemento. Edita en el inspector su color, fondo, borde, radio o tamaño de letra. Vaciar el campo quita la edición. Cada edición vale para ese estilo y tema, y **no modifica ningún archivo**.
4. **Comenta.** Puedes dejar comentarios en un objeto, una pantalla, un diálogo o un elemento concreto.
5. **Copia.** **Copiar cambios** genera un texto que empieza por `CAMBIOS MAPA <proyecto>`, con todas las ediciones y comentarios (tanto de catálogo como de pantallas) y su archivo de origen.
6. **Aplica.** Lleva esos cambios al código (a mano o con un agente) y actualiza el `html` correspondiente.

Las ediciones y comentarios se guardan en el `localStorage` del navegador, con la clave `map-editor-v1:<proyecto>`. No viajan a otros equipos, y borrar los datos del navegador los elimina: copia lo que quieras conservar.

## La simbiosis

### Lo que tu app hace por el mapa

- **Tokens como variables CSS.** Define colores, radios y fuentes como propiedades personalizadas. El mapa detecta los `.css` que tengan tres o más y los carga, así que sus fichas y pantallas usan tus valores.
- **Tema por atributo.** El mapa pone `data-theme="light"` o `data-theme="dark"` en `<html>`, y además la clase `dark` cuando es oscuro.
- **Un componente por archivo.** La detección crea una ficha por archivo (`.jsx`, `.tsx`, `.vue`, `.svelte`, `.html`) y los cambios se rastrean por archivo.
- **`cambios` antes de cada commit.** Sirve como freno en un hook o en CI. Cuando hayas puesto el mapa al día, ejecuta `python maps/mapa.py revisado` e incluye `maps/estado.json` en el commit.

### Lo que el mapa hace por tu app

- **Autodetección.** Encuentra tokens y componentes ignorando `node_modules`, `dist`, `build`, `out`, `.next`, `vendor`, `.git`, entornos virtuales, carpetas ocultas, enlaces simbólicos y su propia carpeta. Si no tienes pantallas propias en `pantallas/`, genera `pantallas/auto-00-app.js` con un resumen navegable.
- **`mapa.json`.** Ajusta `proyecto`, `raiz` (siempre relativa), `tokens` y `ignorar` (patrones `fnmatch`).
- **Módulos y pantallas propias.** Lo que escribas en `objetos/` y `pantallas/` (salvo `auto-*.js`) es tuyo y nunca se sobrescribe.
- **Estilos propuestos.** Las opciones del selector `#selEstilo` de `index.html` definen los estilos válidos. `estilos.css` trae dos ejemplos, A y B, que redefinen variables dentro de `.marco`.

## Cómo está construido

### 1. Contratos de datos (`objetos/` y `pantallas/`)

Todo usa archivos `.js` con comentarios opcionales y una llamada `MAPA.*(...)` con **JSON estricto** (sin Server ni Node, funciona directo en `file://`).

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

En `html` no se admite `<script>`, atributos `on...=`, `javascript:`, recursos remotos (`http`, `https` o `//` en `src`, `href` o `url()`), `<iframe>`, `<object>`, `<embed>`, `<meta>`, `<noscript>`, `<noembed>`, `<noframes>`, `<xmp>` ni `<plaintext>`. `index.html` añade además una política CSP que bloquea manejadores `on...=`.

### 2. El instalador y actualizaciones

`Plantilla/mapa.py` es un solo archivo. Reinstalar es la forma de actualizar el motor sin perder tus módulos, pantallas ni estilos:

```
python Plantilla/mapa.py instalar RUTA_PROYECTO
```

Reemplaza `lienzo.js`, `lienzo.css`, `mapa.py` y `AGENTES.md`. Conserva los demás archivos existentes, incluido `index.html`, y actualiza los bloques `<!-- MAPA:CSS -->`, `<!-- MAPA:OBJETOS -->` y `<!-- MAPA:PANTALLAS -->`.

## Pruebas

Desde la raíz de este repositorio:

```
python -m unittest discover Pruebas
```

Trabajan sobre una copia temporal de `Ejemplo/`. Si `node` está en el `PATH`, comprueban además la sintaxis del motor y la carga de módulos y pantallas; si no, esas pruebas se omiten.

## Estructura del repositorio

```
Abrir demo.bat   instala el mapa en Ejemplo/ y abre la demo interactiva en el navegador
Plantilla/       lo que se instala en tu proyecto (motor, mapa.py, AGENTES.md, objetos y pantallas de ejemplo)
Ejemplo/         app anfitriona inventada para probar
Pruebas/         pruebas automáticas
```

## Licencia

[MIT](LICENSE). Si quieres otra para tu copia, edita `LICENSE`, teniendo en cuenta que la MIT pide conservar el aviso original en las copias del código.
