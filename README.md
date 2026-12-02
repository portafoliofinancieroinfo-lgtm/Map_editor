# Map_editor

Un catálogo visual local, al estilo de Figma o Penpot, de los objetos de interfaz de tu app: tokens, botones, campos, tarjetas, tablas. Los ves juntos en un lienzo, los comparas en claro, oscuro y estilos propuestos, ajustas lo que quieras y copias la lista de cambios para llevarla al código.

Es solo HTML, CSS, JavaScript y Python estándar. Funciona abriendo un archivo (`file://`), sin servidor, sin dependencias y sin IA; ni el motor ni `mapa.py` usan la red.

La idea es una **simbiosis**: la app anfitriona se adapta un poco al mapa y el mapa se adapta a la app.

## Inicio rápido

Necesitas Python 3.8 o superior y un navegador.

```
git clone https://github.com/portafoliofinancieroinfo-lgtm/Map_editor.git
cd Map_editor
python plantilla/mapa.py instalar RUTA_PROYECTO
python RUTA_PROYECTO/maps/mapa.py abrir
```

También puedes abrir `RUTA_PROYECTO/maps/index.html` con doble clic. En Windows está además `Abrir mapa.bat`. Donde tu sistema use `python3`, usa `python3`.

Para probar sin tocar tu app, usa `ejemplo/`, una aplicación inventada y sin dependencias (`ejemplo/maps/` está en `.gitignore`):

```
python plantilla/mapa.py instalar ejemplo
python ejemplo/maps/mapa.py abrir
```

`instalar` acepta `--carpeta` si no quieres usar `maps`:

```
python plantilla/mapa.py instalar RUTA_PROYECTO --carpeta docs/mapa
```

La carpeta debe quedar dentro del proyecto. Si ya existe, tiene contenido y no es un mapa (no hay `mapa.json`), la instalación se cancela sin tocar nada.

## El día a día

Desde la raíz de tu proyecto:

| Comando | Qué hace |
| --- | --- |
| `python maps/mapa.py` | `actualizar`, `validar` y `cambios`, con un resumen |
| `python maps/mapa.py actualizar` | Vuelve a detectar tokens y componentes, regenera `objetos/auto-*.js` y enlaza CSS y módulos en `index.html` |
| `python maps/mapa.py validar` | Revisa todos los `objetos/*.js`. Sale con 1 si hay errores; un `origen` inexistente es solo un aviso |
| `python maps/mapa.py cambios` | Lista archivos de interfaz nuevos, modificados o borrados y los objetos afectados. Sale con 0 sin cambios y 1 con cambios |
| `python maps/mapa.py revisado` | Da por vistos los cambios: guarda la foto actual en `estado.json` |
| `python maps/mapa.py abrir` | Abre el mapa en el navegador |

Si un comando no puede ejecutarse (por ejemplo, falta un marcador en `index.html`), muestra `ERROR` y sale con 2.

## Usar el lienzo

1. **Muévete.** La rueda acerca y aleja; arrastra el fondo (o espacio y arrastrar) para desplazarte. **Ajustar** encuadra todo. A la izquierda están las capas, con búsqueda por ID o nombre.
2. **Compara.** Elige un estilo en el selector y cambia entre modo claro y oscuro.
3. **Prueba.** Selecciona un elemento dentro de una ficha y edita en el inspector su color, fondo, borde, radio o tamaño de letra. Vaciar el campo quita la edición. Cada edición vale para ese estilo y tema, y **no modifica ningún archivo**.
4. **Comenta.** Puedes dejar comentarios en un objeto o en un elemento concreto.
5. **Copia.** **Copiar cambios** genera un texto que empieza por `CAMBIOS MAPA <proyecto>`, con las ediciones y los comentarios: objeto, variante, estilo y tema, elemento y el archivo de origen si lo hay.
6. **Aplica.** Lleva esos cambios al código (a mano o con un agente) y actualiza el `html` del objeto.

Las ediciones y comentarios se guardan en el `localStorage` del navegador, con la clave `map-editor-v1:<proyecto>`. No viajan a otros equipos, y borrar los datos del navegador los elimina: copia lo que quieras conservar. En `file://` varios mapas pueden compartir almacenamiento, así que dos proyectos con el mismo nombre compartirían datos.

## La simbiosis

### Lo que tu app hace por el mapa

Nada de esto es obligatorio, pero cada punto mejora el resultado.

- **Tokens como variables CSS.** Define colores, radios y fuentes como propiedades personalizadas. El mapa detecta los `.css` que tengan tres o más y los carga, así que sus fichas usan tus valores.

  ```css
  :root { --bg-surface: #ffffff; --text-primary: #1c1c1c; --accent-solid: #2f6f5e; --radius: 8px; }
  [data-theme="dark"] { --bg-surface: #17191b; --text-primary: #ececec; }
  ```

- **Tema por atributo.** El mapa pone `data-theme="light"` o `data-theme="dark"` en `<html>`, y además la clase `dark` cuando es oscuro. Si tu tema oscuro responde a uno de los dos, cambia solo.
- **Un componente por archivo.** La detección crea una ficha por archivo (`.jsx`, `.tsx`, `.vue`, `.svelte`, `.html`) y los cambios se rastrean por archivo.
- **`cambios` antes de cada commit.** Como sale con 1 cuando la interfaz cambió sin revisar, sirve de freno en un hook o en CI. En `.git/hooks/pre-commit` (en Linux y macOS, con permiso de ejecución):

  ```sh
  #!/bin/sh
  python maps/mapa.py cambios
  ```

  Cuando hayas puesto el mapa al día, ejecuta `python maps/mapa.py revisado` e incluye `maps/estado.json` en el commit.

### Lo que el mapa hace por tu app

- **Autodetección.** Encuentra tokens y componentes ignorando `node_modules`, `dist`, `build`, `out`, `.next`, `vendor`, `.git`, entornos virtuales, carpetas ocultas, enlaces simbólicos y su propia carpeta. Cada variable aparece como muestra y cada componente como ficha "pendiente de dibujar".
- **`mapa.json`.** Ajusta la detección:

  ```json
  { "proyecto": "Ejemplo", "raiz": "..", "tokens": null, "ignorar": [] }
  ```

  `proyecto` es el nombre del mapa. `raiz` es la ruta al proyecto, relativa a la carpeta del mapa y nunca absoluta. `tokens` en `null` autodetecta; una lista fija las rutas, relativas a la raíz. `ignorar` son patrones tipo `fnmatch` sobre rutas relativas, por ejemplo `"pruebas/*"`.

- **Módulos propios.** Lo que escribas en `objetos/` (salvo `auto-*.js`) es tuyo y nunca se sobrescribe. Cuando un objeto tuyo declara un `origen`, la ficha automática de ese archivo desaparece.
- **Estilos propuestos.** Las opciones del selector `#selEstilo` de `index.html` definen los estilos válidos. `estilos.css` trae dos ejemplos, A y B, que redefinen variables dentro de `.marco`. Para añadir uno: una `<option>` y su bloque de variables. Tu app no se entera hasta que decidas aplicarlo.

## Cómo está construido

Este es el recorrido para entenderlo o reconstruirlo, en orden.

### 1. El contrato de datos

Todo gira alrededor de un archivo por módulo en `objetos/`: comentarios opcionales y una llamada `MAPA.modulo(...)` con JSON estricto.

```js
MAPA.modulo({
  "id": "10",
  "nombre": "Controles",
  "objetos": [
    {
      "id": "CT-01",
      "nombre": "Botón principal",
      "origen": "src/componentes/Boton.jsx",
      "variantes": [
        { "nombre": "Normal", "html": "<button class=\"ej-boton\">Guardar</button>" }
      ]
    }
  ]
});
```

Al ser `.js`, el navegador lo carga con una etiqueta `<script>` incluso desde `file://`. Al ser JSON estricto por dentro, Python lo valida sin Node.

| Nivel | Obligatorio | Opcional |
| --- | --- | --- |
| Módulo | `id`, `nombre`, `objetos` | |
| Objeto | `id` (único en todo el mapa), `nombre`, `variantes` (una o más) | `origen` (relativo a la raíz, con `/`), `apps`, `nota` |
| Variante | `nombre`, `html` | |

En `html` no se admite `<script>`, atributos `on...=`, `javascript:`, recursos remotos (`http`, `https` o `//` en `src`, `href` o `url()`), `<iframe>`, `<object>`, `<embed>`, `<meta>`, `<noscript>`, `<noembed>`, `<noframes>`, `<xmp>` ni `<plaintext>`. El validador es un filtro, no un sanitizador completo: `index.html` añade una política CSP que impide ejecutar atributos `on...=`. Los estilos de tus fichas van en `objetos/objetos.css`.

### 2. El motor

`index.html` carga, en este orden: `tokens.css` (valores por defecto), el CSS de tu app, `objetos/objetos.css`, `estilos.css` y `lienzo.css`. Después define el registro `window.MAPA`, carga los módulos y por último `lienzo.js`, que:

- **Dibuja** cada módulo, objeto y variante en un marco.
- **Mueve el lienzo** con desplazamiento y zoom.
- **Selecciona** elementos y los vuelve a encontrar al recargar mediante su ruta dentro de la ficha más una firma del elemento. La clase de selección es `me-sel`.
- **Guarda ediciones y comentarios** en `localStorage`.
- **Genera el informe** de "Copiar cambios".

La interfaz propia del lienzo usa solo variables `--me-*`, para que el CSS de tu app no tenga que sostenerla.

### 3. El instalador

`mapa.py` es un solo archivo. `instalar` copia la plantilla y ejecuta `actualizar`. Reinstalar es la forma de actualizar el motor:

```
python plantilla/mapa.py instalar RUTA_PROYECTO
```

Reemplaza `lienzo.js`, `lienzo.css`, `mapa.py` y `AGENTES.md`. Conserva los demás archivos existentes, incluido `index.html`, y no vuelve a copiar el módulo de ejemplo. Si usaste `--carpeta`, repítelo.

En `index.html`, `actualizar` solo cambia el nombre en `data-proyecto` y lo que hay entre los marcadores, cada uno en su línea:

```html
<!-- MAPA:CSS -->
<!-- /MAPA:CSS -->

<!-- MAPA:OBJETOS -->
<!-- /MAPA:OBJETOS -->
```

El primero recibe los enlaces al CSS de tu app; el segundo, los scripts de `objetos/*.js` en orden alfabético. El lienzo ordena los módulos por su `id`, así que conviene numerar igual archivo e `id`. Genera `objetos/auto-00-tokens.js` y `objetos/auto-90-componentes.js`, con IDs derivados de la ruta para que no cambien al añadir archivos.

### 4. El validador

`validar` extrae el JSON de cada módulo y comprueba campos obligatorios, IDs de objeto repetidos, `origen` relativo y `html` prohibido. Cada error indica el archivo y, cuando lo hay, el ID.

### 5. Las huellas

`estado.json` guarda un hash por archivo de interfaz (CSS y componentes). `cambios` compara esa foto con el disco y cruza los resultados con el `origen` de cada objeto. La primera ejecución de `actualizar` crea la foto; después solo `revisado` la renueva.

## Capa de IA (opcional)

La instalación incluye `AGENTES.md`. Pide a tu agente algo como "sigue `maps/AGENTES.md`" y podrá leer los cambios pendientes, dibujar las fichas automáticas como módulos propios (se pueden repartir por área entre varios agentes), aplicar al código el texto de "Copiar cambios" y cerrar con `actualizar`, `validar` y `revisado`. Revisa lo que haga como cualquier cambio de código.

## Límites

- Las fichas automáticas **no renderizan** el componente: marcan que existe y dónde está. El dibujo es HTML que escribe una persona o un agente.
- No ejecuta React, Vue, Svelte ni la lógica de tu app. Lo dibujado puede quedar desfasado; `cambios` avisa de que el origen se modificó, no de que el dibujo sea fiel.
- El CSS global de tu app se carga en la misma página y **puede filtrarse** a la interfaz del lienzo o chocar con él. Si ese CSS pide recursos remotos (fuentes, imágenes), el navegador los pedirá.
- CSS que dependa de un paso de compilación (preprocesadores, utilidades generadas, módulos CSS) no se compila aquí.
- Los `objetos/*.js` **son código ejecutable**. Abre solo mapas de confianza. Que `validar` pase no convierte en seguro un archivo ajeno.
- Las muestras copian nombres y valores de tus variables CSS y las fichas, rutas de archivos. Revísalo antes de compartir el mapa. `mapa.py` no lee `.env` ni archivos que no sean de interfaz, y no usa la red.

## Pruebas

Desde la raíz de este repositorio:

```
python -m unittest discover pruebas
```

Trabajan sobre una copia temporal de `ejemplo/`. Si `node` está en el `PATH`, comprueban además la sintaxis del motor y la carga de los módulos; si no, esas pruebas se omiten.

## Estructura del repositorio

```
plantilla/   lo que se instala en tu proyecto (motor, mapa.py, AGENTES.md, objetos de ejemplo)
ejemplo/     app anfitriona inventada para probar
pruebas/     pruebas automáticas
```

## Licencia

[MIT](LICENSE). Si quieres otra para tu copia, edita `LICENSE`, teniendo en cuenta que la MIT pide conservar el aviso original en las copias del código.
