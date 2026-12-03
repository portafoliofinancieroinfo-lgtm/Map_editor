#!/usr/bin/env python3
"""Instalador y mantenimiento del mapa visual. Solo biblioteca estándar, sin red.

Desde el repositorio:  python Plantilla/motor/mapa.py instalar RUTA_PROYECTO [--carpeta Map_editor]
Ya instalado:          python Map_editor/motor/mapa.py [actualizar|validar|cambios|revisado|indice|abrir]
"""
import argparse
import fnmatch
import hashlib
import html
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import webbrowser
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote

MOTOR_DIR = Path(__file__).resolve().parent
AQUI = MOTOR_DIR.parent
MOTOR = ("motor/lienzo.js", "motor/lienzo.css", "motor/mapa.py", "motor/AGENTES.md", "Abrir mapa.exe")  # se sobrescriben al reinstalar
PROPIOS = ("motor/index.html", "motor/tokens.css", "motor/estilos.css", "objetos/objetos.css")
EJEMPLOS = (
    "objetos/01-ejemplo.js",
    "pantallas/00-app.js",
    "pantallas/01-plantas.js",
    "pantallas/02-riego.js",
    "pantallas/03-ajustes.js",
)  # solo en instalación nueva
COMPONENTES = (".jsx", ".tsx", ".vue", ".svelte", ".html")
OMITIR = {"node_modules", "dist", "build", "out", "vendor", "__pycache__", "venv", "env", "site-packages"}


class Fallo(Exception):
    pass


def leer(ruta):
    """Texto UTF-8 de un archivo propio del mapa; si no lo es, se aborta antes que corromperlo."""
    try:
        return ruta.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        raise Fallo("%s no está en UTF-8" % ruta)


def escribir(ruta, texto):
    if os.path.islink(str(ruta)):
        raise Fallo("%s es un enlace; no se escribe a través de él" % ruta)
    datos = texto.encode("utf-8")
    if not ruta.exists() or ruta.read_bytes() != datos:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_bytes(datos)


def a_json(valor):
    return json.dumps(valor, ensure_ascii=False, indent=2) + "\n"


def relativa_segura(ruta):
    return not (re.match(r"[\\/]|[A-Za-z]:", ruta) or "\\" in ruta or ".." in ruta.split("/"))


def leer_config(mapa):
    archivo = mapa / "motor" / "mapa.json"
    if not archivo.is_file():
        raise Fallo("%s no es un mapa instalado (falta motor/mapa.json). Usa: instalar RUTA_PROYECTO" % mapa)
    try:
        c = json.loads(leer(archivo).lstrip("\ufeff"))
        textos = lambda v: isinstance(v, list) and all(isinstance(x, str) for x in v)
        c.setdefault("tokens", None)
        c.setdefault("ignorar", [])
        c.setdefault("url_app", None)
        url_app = c["url_app"]
        url_valida = url_app is None or (
            isinstance(url_app, str)
            and re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?/?$", url_app.strip(), re.I) is not None
        )
        valido = (isinstance(c["proyecto"], str) and isinstance(c["raiz"], str)
                  and not re.match(r"[\\/]|[A-Za-z]:", c["raiz"]) and (c["tokens"] is None or textos(c["tokens"]))
                  and textos(c["ignorar"]) and url_valida)
    except (ValueError, KeyError, TypeError, AttributeError):
        valido = False
    if not valido:
        raise Fallo("%s inválido: se espera proyecto, raiz (relativa), tokens (null o lista), ignorar (lista), url_app (null o http://127.0.0.1|localhost)" % archivo)
    return c


# ---------------------------------------------------------------- archivos del anfitrión

def es_enlace(ruta):
    """Symlink o junction de Windows."""
    real = os.path.join(os.path.realpath(os.path.dirname(ruta)), os.path.basename(ruta))
    return os.path.islink(ruta) or os.path.normcase(os.path.realpath(ruta)) != os.path.normcase(real)


def recorrer(mapa, config):
    """(ruta relativa con "/", Path) de cada archivo del anfitrión, sin carpetas omitidas ni ignorados."""
    raiz = (mapa / config["raiz"]).resolve()
    if not raiz.is_dir():
        raise Fallo("La raíz del proyecto no existe: %s" % raiz)
    ignorado = lambda rel: any(fnmatch.fnmatchcase(rel, p) for p in config["ignorar"])
    for carpeta, subcarpetas, nombres in os.walk(str(raiz)):
        subcarpetas[:] = [
            d for d in subcarpetas
            if not d.startswith(".") and d.lower() not in OMITIR
            and not es_enlace(os.path.join(carpeta, d))
            and not os.path.isfile(os.path.join(carpeta, d, "pyvenv.cfg"))
            and Path(carpeta, d).resolve() != mapa
        ]
        for nombre in nombres:
            ruta = Path(carpeta, nombre)
            rel = ruta.relative_to(raiz).as_posix()
            if (not nombre.startswith(".") and not es_enlace(str(ruta)) and ruta.is_file() and not ignorado(rel)
                    # nombres no representables en UTF-8 (posible en Linux) no caben en el mapa
                    and rel.encode("utf-8", "ignore").decode("utf-8") == rel):
                yield rel, ruta


def archivos_interfaz(mapa, config):
    """{ruta relativa con "/": Path} de los .css y componentes del proyecto anfitrión."""
    raiz = (mapa / config["raiz"]).resolve()
    salida = {rel: ruta for rel, ruta in recorrer(mapa, config) if ruta.suffix.lower() in COMPONENTES + (".css",)}
    for rel in config["tokens"] or []:
        ruta = raiz / rel
        if not relativa_segura(rel) or not rel.lower().endswith(".css") or raiz not in ruta.resolve().parents:
            raise Fallo("motor/mapa.json, tokens: '%s' debe ser un .css relativo y dentro del proyecto" % rel)
        if ruta.is_file():
            salida[posixpath.normpath(rel)] = ruta
        else:
            print("aviso: token CSS inexistente: %s" % rel)
    return dict(sorted(salida.items()))


def variables_css(ruta):
    texto = ruta.read_bytes().decode("utf-8-sig", "replace")
    texto = re.sub(r"/\*.*?\*/", "", texto, flags=re.S)
    pares = {}
    for nombre, valor in re.findall(r"(?<=[{;])\s*(--[\w-]+)\s*:([^;{}]*)(?=[;}])", texto):
        pares.setdefault(nombre, " ".join(valor.split()))
    return pares


# ---------------------------------------------------------------- módulos, pantallas y validación

REMOTO = re.compile(r"^(https?:|//)", re.I)
URL_REMOTA = re.compile(r"(url\(\s*['\"]?|@import\s+['\"]|image-set\([^;]*?['\"])\s*(https?:|//)", re.I)


class Revisor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.errores, self.en_style = [], False

    def handle_starttag(self, etiqueta, atributos):
        if etiqueta in ("script", "iframe", "object", "embed", "meta",
                        "noscript", "noembed", "noframes", "xmp", "plaintext"):
            self.errores.append("etiqueta <%s> prohibida" % etiqueta)
        self.en_style = etiqueta == "style"
        for nombre, valor in atributos:
            junto = re.sub(r"[\x00-\x20]", "", valor or "")
            if nombre.startswith("on"):
                self.errores.append("atributo %s prohibido" % nombre)
            if "javascript:" in junto.lower():
                self.errores.append("javascript: prohibido")
            remoto = nombre in ("src", "href", "xlink:href", "poster", "data", "action", "formaction",
                                "background", "to", "from") and REMOTO.match(junto)
            if nombre in ("srcset", "values"):
                remoto = any(REMOTO.match(x.strip()) for x in re.split("[,;]", valor or ""))
            if remoto or URL_REMOTA.search(valor or ""):
                self.errores.append("recurso remoto en %s" % nombre)

    def handle_endtag(self, etiqueta):
        self.en_style = False

    def handle_data(self, texto):
        if self.en_style and URL_REMOTA.search(texto):
            self.errores.append("recurso remoto en <style>")


def errores_html(texto):
    revisor = Revisor()
    try:
        revisor.feed(texto)
        revisor.close()
    except Exception as e:  # HTMLParser puede fallar con declaraciones malformadas
        return ["html ilegible: %s" % e]
    return revisor.errores


def parsear_llamada(texto, permitidas):
    hueco = re.compile(r"(\s+|/\*.*?\*/|//[^\n]*)*", re.S)
    texto = texto.lstrip("\ufeff")
    nombres = "|".join(re.escape(n) for n in permitidas)
    inicio = re.compile(r"MAPA\.(%s)\(\s*" % nombres).match(texto, hueco.match(texto).end())
    if not inicio:
        esperado = " o ".join("MAPA.%s(<JSON>);" % n for n in permitidas)
        raise ValueError("se esperaba %s" % esperado)

    def no_estricto(c):
        raise ValueError("%s no es JSON estricto" % c)

    datos, fin = json.JSONDecoder(parse_constant=no_estricto).raw_decode(texto, inicio.end())
    cierre = re.compile(r"\s*\)\s*;?").match(texto, fin)
    if not cierre or hueco.match(texto, cierre.end()).end() != len(texto):
        raise ValueError("contenido inesperado después del JSON")
    return inicio.group(1), datos


def parsear_modulo(texto):
    return parsear_llamada(texto, ("modulo",))[1]


def revisar_modulos(mapa, archivos):
    """Valida archivos objetos/*.js. Devuelve (errores, avisos, [(archivo, objeto)])."""
    raiz = mapa / leer_config(mapa)["raiz"]
    errores, avisos, objetos, vistos = [], [], [], {}
    texto = lambda d, k: isinstance(d.get(k), str) and d[k].strip() != ""
    for archivo in archivos:
        donde = "objetos/" + archivo.name
        try:
            m = parsear_modulo(leer(archivo))
        except (ValueError, Fallo, OSError, RecursionError) as e:
            errores.append("%s: %s" % (donde, e))
            continue
        if not (isinstance(m, dict) and texto(m, "id") and texto(m, "nombre") and isinstance(m.get("objetos"), list)):
            errores.append("%s: el módulo necesita id, nombre y objetos (lista)" % donde)
            continue
        for i, o in enumerate(m["objetos"]):
            if not isinstance(o, dict) or not texto(o, "id"):
                errores.append("%s: objeto #%d sin id" % (donde, i + 1))
                continue
            quien = "%s [%s]" % (donde, o["id"])
            fallos = []
            if o["id"] in vistos:
                fallos.append("id repetido (ya está en %s)" % vistos[o["id"]])
            vistos.setdefault(o["id"], donde)
            if not texto(o, "nombre"):
                fallos.append("falta nombre")
            for k in ("origen", "nota"):
                if k in o and not isinstance(o[k], str):
                    fallos.append("%s debe ser texto" % k)
            if "apps" in o and not (isinstance(o["apps"], list) and all(isinstance(a, str) for a in o["apps"])):
                fallos.append("apps debe ser una lista de textos")
            variantes = o.get("variantes")
            if not isinstance(variantes, list) or not variantes:
                fallos.append("necesita al menos una variante")
                variantes = []
            for v in variantes:
                if not (isinstance(v, dict) and texto(v, "nombre") and isinstance(v.get("html"), str)):
                    fallos.append("cada variante necesita nombre y html")
                else:
                    fallos += ["variante '%s': %s" % (v["nombre"], e) for e in errores_html(v["html"])]
            origen = o.get("origen")
            if isinstance(origen, str) and origen:
                if not relativa_segura(origen):
                    fallos.append('origen debe ser relativo al proyecto y con "/": %s' % origen)
                elif not (raiz / origen).exists():
                    avisos.append("%s: el origen no existe: %s" % (quien, origen))
            errores += ["%s: %s" % (quien, f) for f in fallos]
            objetos.append((archivo.name, o))
    return errores, avisos, objetos


def revisar_pantallas(mapa, archivos):
    """Valida archivos pantallas/*.js. Devuelve (errores, avisos, [(archivo, tipo, datos)])."""
    raiz = mapa / leer_config(mapa)["raiz"]
    errores, avisos, registros = [], [], []
    vistos_pan, vistos_dlg = {}, {}
    texto = lambda d, k: isinstance(d.get(k), str) and d[k].strip() != ""
    for archivo in archivos:
        donde = "pantallas/" + archivo.name
        try:
            tipo, datos = parsear_llamada(leer(archivo), ("app", "pantalla"))
        except (ValueError, Fallo, OSError, RecursionError) as e:
            errores.append("%s: %s" % (donde, e))
            continue
        if not isinstance(datos, dict):
            errores.append("%s: se esperaba un objeto JSON" % donde)
            continue
        if tipo == "app":
            fallos = []
            for k in ("nombre", "inicio", "marco"):
                if k in datos and not isinstance(datos[k], str):
                    fallos.append("%s debe ser texto" % k)
            if isinstance(datos.get("marco"), str):
                fallos += ["marco: %s" % e for e in errores_html(datos["marco"])]
            errores += ["%s: %s" % (donde, f) for f in fallos]
            registros.append((archivo.name, tipo, datos))
            continue

        if not texto(datos, "id"):
            errores.append("%s: falta id de pantalla" % donde)
            continue
        quien = "%s [%s]" % (donde, datos["id"])
        fallos = []
        if datos["id"] in vistos_pan:
            fallos.append("id repetido (ya está en %s)" % vistos_pan[datos["id"]])
        vistos_pan.setdefault(datos["id"], donde)
        if not texto(datos, "nombre"):
            fallos.append("falta nombre")
        if not isinstance(datos.get("html"), str):
            fallos.append("falta html")
        else:
            fallos += errores_html(datos["html"])
        for k in ("grupo", "nota", "origen"):
            if k in datos and not isinstance(datos[k], str):
                fallos.append("%s debe ser texto" % k)
        origen = datos.get("origen")
        if isinstance(origen, str) and origen:
            if not relativa_segura(origen):
                fallos.append('origen debe ser relativo al proyecto y con "/": %s' % origen)
            elif not (raiz / origen).exists():
                avisos.append("%s: el origen no existe: %s" % (quien, origen))
        if "dialogos" in datos:
            dlgs = datos["dialogos"]
            if not isinstance(dlgs, list):
                fallos.append("dialogos debe ser una lista")
                dlgs = []
            for d in dlgs:
                if not isinstance(d, dict) or not texto(d, "id") or not texto(d, "nombre") or not isinstance(d.get("html"), str):
                    fallos.append("cada diálogo necesita id, nombre y html")
                    continue
                if d["id"] in vistos_dlg:
                    fallos.append("diálogo '%s' repetido (ya está en %s)" % (d["id"], vistos_dlg[d["id"]]))
                vistos_dlg.setdefault(d["id"], donde)
                fallos += ["diálogo '%s': %s" % (d["id"], e) for e in errores_html(d["html"])]
        errores += ["%s: %s" % (quien, f) for f in fallos]
        registros.append((archivo.name, tipo, datos))
    return errores, avisos, registros


def modulos(mapa):
    return sorted((p for p in (mapa / "objetos").glob("*.js") if p.is_file()), key=lambda p: p.name)


def pantallas(mapa):
    carpeta = mapa / "pantallas"
    if not carpeta.is_dir():
        return []
    return sorted((p for p in carpeta.glob("*.js") if p.is_file()), key=lambda p: p.name)


def origen_de(objeto):
    o = objeto.get("origen")
    return posixpath.normpath(o) if isinstance(o, str) and o else None


# ---------------------------------------------------------------- archivos compartidos entre apps

CODIGO = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts")
IMPORTABLES = CODIGO + (".vue", ".svelte", ".css")
TEXTO_O_COMENTARIO = re.compile(
    r"""("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|//[^\n]*|/\*.*?\*/""", re.S)
DESDE = re.compile(r"""\b(import|export)\b((?:(?!\b(?:import|export)\b)[\w$*{}\s,])*?)\bfrom\s*['"]([^'"\n]+)['"]""")
SUELTO = re.compile(r"""\bimport\s*['"]([^'"\n]+)['"]|\b(?:import|require)\s*\(\s*['"`]([^'"`$\n]+)['"`]""")
CSS_IMPORT = re.compile(r"""@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)""")
DECLARA = r"\bexport\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\b\s*\*?|class|const|let|var|type|interface|enum)\s*%s(?![\w$])"


def sin_comentarios(ruta):
    texto = ruta.read_bytes().decode("utf-8-sig", "replace")
    if ruta.suffix.lower() == ".css":  # en CSS "//" no es comentario
        return re.sub(r"/\*.*?\*/", "", texto, flags=re.S)
    return TEXTO_O_COMENTARIO.sub(lambda m: m[1] or " ", texto)


def pares_de(clausula):
    """[(nombre original, nombre visible)] de una cláusula import/export; None si arrastra todo."""
    llaves = re.search(r"\{(.*)\}", clausula, re.S)
    resto = re.sub(r"^\s*type\b|\{.*\}", "", clausula, flags=re.S).strip(" ,\r\n\t")
    if "*" in resto:
        return None
    pares = [("default", resto)] if resto else []
    for trozo in (llaves[1].split(",") if llaves else []):
        partes = re.split(r"\s+as\s+", re.sub(r"^type\s+(?!as\b)", "", trozo.strip()))
        if partes[0]:
            pares.append((partes[0], partes[-1]))
    return pares or None


def importaciones(ruta):
    """[(especificador, nombres pedidos o None = todo)]."""
    texto = sin_comentarios(ruta)
    tipo = ruta.suffix.lower()
    salida = []
    if tipo != ".css":
        for _, clausula, spec in DESDE.findall(texto):
            pares = pares_de(clausula)
            salida.append((spec, pares and [p[0] for p in pares]))
        salida += [(a or b, None) for a, b in SUELTO.findall(texto)]
    if tipo not in CODIGO:
        salida += [(spec, None) for spec in CSS_IMPORT.findall(texto)]
    return salida


def es_barril(ruta):
    """index.* de código que solo reexporta."""
    if ruta.stem.lower() != "index" or ruta.suffix.lower() not in CODIGO:
        return False
    texto = sin_comentarios(ruta)
    resto = re.sub(r"""\bexport\b[\w$*{}\s,]*?\bfrom\s*['"][^'"\n]+['"]|['"]use \w+['"]|;""", "", texto)
    return bool(DESDE.search(texto)) and not resto.strip()


def leer_json_laxo(ruta):
    """package.json o tsconfig (comentarios y comas finales); {} con aviso si no se entiende."""
    try:
        texto = TEXTO_O_COMENTARIO.sub(lambda m: m[1] or " ", ruta.read_bytes().decode("utf-8-sig"))
        datos = json.loads(re.sub(r'("(?:\\.|[^"\\])*")|,(?=\s*[}\]])', lambda m: m[1] or "", texto))
        if isinstance(datos, dict):
            return datos
    except (ValueError, RecursionError):
        pass
    print("aviso: JSON ilegible: %s" % ruta)
    return {}


def alias_de(carpeta, configs):
    """[(patrón, destino relativo a la raíz)] de compilerOptions.paths, del prefijo más largo al más corto."""
    salida = []
    for ruta in configs:  # shortcut: no sigue "extends"; añadirlo si un proyecto declara ahí sus paths
        opciones = leer_json_laxo(ruta).get("compilerOptions")
        if not isinstance(opciones, dict) or not isinstance(opciones.get("paths"), dict):
            continue
        base = posixpath.join(carpeta, str(opciones.get("baseUrl") or "."))
        for patron, destinos in opciones["paths"].items():
            if isinstance(destinos, list):
                salida += [(patron, posixpath.join(base, d)) for d in destinos if isinstance(d, str)]
    return sorted(salida, key=lambda a: -len(a[0].split("*")[0]))


def resolver(desde, spec, alias, todos):
    """Ruta relativa a la raíz del archivo importado, o None (paquete externo o inexistente)."""
    spec = spec.split("?")[0]
    relativa = posixpath.join(posixpath.dirname(desde), spec)
    bases = []
    if spec.startswith("."):
        bases.append(relativa)
    else:
        for patron, destino in alias:
            antes, estrella, despues = patron.partition("*")
            if estrella and len(spec) >= len(antes + despues) and spec.startswith(antes) and spec.endswith(despues):
                bases.append(destino.replace("*", spec[len(antes):len(spec) - len(despues)]))
            elif spec == patron:
                bases.append(destino)
        if desde.lower().endswith(".css"):  # en CSS "tokens.css" es relativo
            bases.append(relativa)
    for base in map(posixpath.normpath, bases):
        candidatos = [base] + [base + e for e in IMPORTABLES]
        candidatos += [posixpath.normpath(posixpath.join(base, "index" + e)) for e in IMPORTABLES]
        for c in candidatos:
            if c in todos:
                return c
    return None


def mas_nuevo(carpetas):
    """Fecha del archivo modificado más reciente, sin contar dependencias ni compilados."""
    ultimo = 0.0
    for carpeta in carpetas:
        for actual, subs, nombres in os.walk(str(carpeta)):
            subs[:] = [s for s in subs if s not in ("node_modules", "dist") and not s.startswith(".")]
            for n in nombres:
                ultimo = max(ultimo, os.path.getmtime(os.path.join(actual, n)))
    return ultimo


def armar_galerias(mapa, config):
    """Rearma con "npm run galeria" la galería de cada app cuyas fuentes cambiaron. Si falla, avisa y sigue; devuelve si todas quedaron al día."""
    al_dia = True
    galeria = config.get("galeria") or {}
    raiz = (mapa / config.get("raiz", "..")).resolve()
    for app, url in galeria.get("apps", {}).items():
        carpeta, salida = (raiz / app).resolve(), (mapa / "motor" / url).resolve()
        if raiz not in carpeta.parents or mapa.resolve() not in salida.parents:
            print("aviso: galería fuera del proyecto, no se arma: %s" % app)
            continue
        fuentes = [carpeta] + [raiz / f for f in galeria.get("fuentes", [])]
        if salida.is_file() and salida.stat().st_mtime >= mas_nuevo(fuentes):
            continue
        npm = shutil.which("npm")
        if not npm or not (carpeta / "node_modules").is_dir():
            print("aviso: no se armó la galería de %s: falta npm o ejecutar npm install" % app)
            al_dia = False
            continue
        print("armando la galería de %s..." % app, flush=True)
        hecho = subprocess.run([npm, "run", "galeria"], cwd=str(carpeta), capture_output=True,
                               text=True, encoding="utf-8", errors="replace")
        if hecho.returncode:
            print("aviso: falló la galería de %s:\n%s" % (app, (hecho.stdout + hecho.stderr)[-1500:]))
            al_dia = False
    return al_dia


def compartidos(mapa, config, interfaz):
    """Datos de motor/compartidos.js: apps (carpetas con package.json) y quién usa cada archivo compartido."""
    todos, paquetes, tsconfigs = dict(interfaz), {}, {}
    for rel, ruta in recorrer(mapa, config):
        carpeta = posixpath.dirname(rel) or "."
        if ruta.name == "package.json":
            paquetes[carpeta] = ruta
        elif fnmatch.fnmatchcase(ruta.name, "tsconfig*.json"):
            tsconfigs.setdefault(carpeta, []).append(ruta)
        elif ruta.suffix.lower() in IMPORTABLES:
            todos[rel] = ruta
    alias = {a: alias_de(a, sorted(tsconfigs.get(a, []))) for a in paquetes}

    def duena(rel):
        """App más profunda que contiene el archivo, o None."""
        while rel:
            rel = posixpath.dirname(rel)
            if (rel or ".") in paquetes:
                return rel or "."
        return None

    def destino_de(rel, spec, de):
        """Fuera de toda app valen los alias de la app consumidora (de)."""
        return resolver(rel, spec, alias.get(duena(rel) or de, []), todos)

    def declara(rel, nombre, de, vistos):
        if rel in vistos:
            return False
        vistos.add(rel)
        texto = sin_comentarios(todos[rel])
        if re.search(DECLARA % re.escape(nombre), texto):
            return True
        for llaves in re.findall(r"\bexport\b\s*(?:type\s*)?(\{[^}]*\})", texto):
            if nombre in [p[1] for p in pares_de(llaves) or []]:
                return True
        for verbo, clausula, spec in DESDE.findall(texto):
            if verbo == "export" and clausula.strip() == "*":
                destino = destino_de(rel, spec, de)
                if destino and declara(destino, nombre, de, vistos):
                    return True
        return False

    def finales(rel, nombres, de, vistos):
        """Archivos que aportan los nombres pedidos (None = todos), atravesando barriles index."""
        ruta = todos[rel]
        if ruta.stem.lower() != "index" or ruta.suffix.lower() not in CODIGO or (nombres is None and not es_barril(ruta)):
            return {rel}
        reexportes, estrellas = {}, []
        for verbo, clausula, spec in DESDE.findall(sin_comentarios(ruta)):
            destino = destino_de(rel, spec, de) if verbo == "export" else None
            if not destino:
                continue
            espacio = re.search(r"\*\s*as\s+([\w$]+)", clausula)
            if espacio:
                reexportes[espacio[1]] = (destino, None)
            elif clausula.strip() == "*":
                estrellas.append(destino)
            else:
                reexportes.update({visible: (destino, [original]) for original, visible in pares_de(clausula) or []})
        salida, pedidos = set(), []
        if nombres is None:
            pedidos = list(reexportes.values()) + [(d, None) for d in estrellas]
        for n in nombres or []:
            if n in reexportes:
                pedidos.append(reexportes[n])
                continue
            declaran = [d for d in estrellas if declara(d, n, de, set())]
            if declaran:
                pedidos += [(d, [n]) for d in declaran]
            elif estrellas and not declara(rel, n, de, set()):
                pedidos += [(d, None) for d in estrellas]
            else:
                salida.add(rel)
        for destino, pide in pedidos:
            clave = (destino, tuple(pide) if pide is not None else None)
            if clave not in vistos:
                vistos.add(clave)
                salida |= finales(destino, pide, de, vistos)
        return salida

    cache = {}

    def dependencias(rel, de):
        clave = (rel, duena(rel) or de)
        if clave not in cache:
            salida = set()
            for spec, nombres in importaciones(todos[rel]):
                destino = destino_de(rel, spec, de)
                if destino:
                    salida |= finales(destino, nombres, de, set())
            cache[clave] = salida - {rel}
        return cache[clave]

    def elegible(rel):
        bajo = "/" + rel.lower()
        return (bajo.endswith(COMPONENTES + (".css", ".ts")) and not bajo.endswith(".d.ts")
                and not re.search(r"\.(test|spec)\.[^/]+$|/__tests__/", bajo) and not es_barril(todos[rel]))

    def biblioteca(rel):
        """Carpeta más alta que contiene a rel y no contiene ninguna app; None si no hay."""
        partes = rel.split("/")[:-1]
        for i in range(1, len(partes) + 1):
            carpeta = "/".join(partes[:i])
            if not any(a == carpeta or a.startswith(carpeta + "/") for a in paquetes):
                return carpeta
        return None

    propios = {}
    for rel in sorted(todos):
        propios.setdefault(duena(rel), []).append(rel)
    elementos, bibliotecas, usos = set(), set(), {}
    for app in sorted(paquetes):
        directo, via, pendientes, vistos = {}, {}, [], set()
        for rel in propios.get(app, []):
            for d in dependencias(rel, app):
                directo.setdefault(d, set()).add(rel)
                if duena(d) != app:
                    pendientes.append(d)
        while pendientes:
            rel = pendientes.pop()
            if rel in vistos:
                continue
            vistos.add(rel)
            elementos.add(rel)
            if duena(rel) in (None, "."):
                bibliotecas.add(biblioteca(rel))
            for d in dependencias(rel, app):
                via.setdefault(d, set()).add(rel)
                if duena(d) != app:
                    pendientes.append(d)
        usos[app] = (directo, via)
    elementos.update(r for r in todos if any(b and r.startswith(b + "/") for b in bibliotecas))

    raiz = (mapa / config["raiz"]).resolve()
    nombres = {a: str(leer_json_laxo(paquetes[a]).get("name") or (raiz / a).name) for a in sorted(paquetes)}
    genericas = {"react", "ui", "go", "web", "frontend", "front", "client", "app", "src", "apps"}
    originales = list(nombres.values())
    for a, n in list(nombres.items()):
        if n.lower() in genericas or originales.count(n) > 1:
            # "Apps/Contable/Go/Ui/React" se reconoce por "Contable", no por el nombre del andamiaje
            nombres[a] = next((p for p in reversed(a.split("/")) if p.lower() not in genericas), a)
    return {
        "apps": [{"id": a, "nombre": n} for a, n in nombres.items()],
        "elementos": [
            {"origen": e, "nombre": posixpath.splitext(posixpath.basename(e))[0],
             "usos": {a: {"directo": sorted(d.get(e, ())), "via": sorted(v.get(e, ()))}
                      for a, (d, v) in usos.items() if e in d or e in v}}
            for e in sorted(elementos) if elegible(e)
        ],
        # lo que importa cada archivo de código; actualizar lo pasa a relaciones.js
        "_deps": {rel: sorted(dependencias(rel, app)) for app in sorted(paquetes) for rel in propios.get(app, [])
                  if rel.lower().endswith(CODIGO)} | {
            e: sorted(dependencias(e, de)) for e in sorted(elementos) if e.lower().endswith(CODIGO)
            for de in [next((a for a, (d, v) in usos.items() if e in d or e in v), None)] if de},
    }


# ---------------------------------------------------------------- relaciones con el código (modo desarrollador)

API_LLAMADA = re.compile(r"""\bapi\w*\s*(?:<[^>()]*>)?\s*\(\s*['"]([\w-]+)['"]|['"`]((?:/[\w-]+)*/api/[\w-]+)""")
SLOT = re.compile(r"""(?<!\[)data-slot=\s*\{?\s*['"]([\w-]+)['"]""")
RUTA_GO = re.compile(r'^\s*"([A-Za-z_]\w*)"\s*:\s*\{(.*)$')
HANDLE_GO = re.compile(r'\bHandleFunc\(\s*"([^"]+)"\s*,\s*([^)]+)\)')
TRIM_PREFIX_GO = re.compile(r'strings\.TrimPrefix\([^,]+,\s*"(/[^"]*/)"\)')
CASE_GO = re.compile(r'^\s*case\s+"([^"]+)"\s*:')
METHOD_GO = re.compile(r'\bhttp\.Method(Get|Post|Put|Patch|Delete)\b')
HANDLER_CALL_GO = re.compile(r'\b([\w.]+)\(\s*w\s*,\s*r\s*\)')
FUNC_GO = re.compile(r"^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[\[(]")


def leer_codigo(ruta):
    """Texto de un archivo del anfitrión: un byte raro no debe frenar el mapa."""
    return ruta.read_bytes().decode("utf-8", "replace")


def rutas_go(raiz, back):
    """Rutas de las tablas de un backend en Go ("nombre": {"GET", ..., funcion}) y dónde está cada función."""
    carpeta = raiz / back
    textos = {}
    for actual, subs, nombres in os.walk(str(carpeta)):
        subs[:] = [s for s in subs if not s.startswith(".") and s.lower() not in OMITIR and s.lower() != "testdata"]
        for n in nombres:
            if n.endswith(".go") and not n.endswith("_test.go"):
                ruta = Path(actual, n)
                textos[ruta.relative_to(raiz).as_posix()] = leer_codigo(ruta).splitlines()
    definiciones = {}  # nombre -> [(archivo, línea)]: el mismo nombre puede existir en varios paquetes
    for rel, lineas in sorted(textos.items()):
        for i, linea in enumerate(lineas, 1):
            m = FUNC_GO.match(linea)
            if m:
                definiciones.setdefault(m[1], []).append((rel, i))

    def donde(fn, rel, i):
        """La función del mismo paquete (carpeta) que la tabla, salvo "paquete.Funcion"; si no, la primera con ese nombre."""
        sitios = definiciones.get(fn.split(".")[-1], []) if fn else []
        mismo = [s for s in sitios if "." not in fn and posixpath.dirname(s[0]) == posixpath.dirname(rel)]
        return (mismo or sitios or [(rel, i)])[0]
    salida = {}
    for rel, lineas in sorted(textos.items()):
        for i, linea in enumerate(lineas, 1):
            m = RUTA_GO.match(linea)
            cuerpo = m and m[2].split("//")[0]
            metodo = cuerpo and re.search(r'"(GET|POST|PUT|PATCH|DELETE)"', cuerpo)
            if not metodo:
                continue
            fn = re.search(r"\bFn:\s*([\w.]+)", cuerpo) or re.search(r",\s*([A-Za-z_][\w.]*)\s*\}", cuerpo)
            fn = fn[1] if fn and fn[1] not in ("true", "false", "func", "nil") else None
            archivo, num = donde(fn, rel, i)
            salida[m[1]] = {"metodo": metodo[1], "fn": fn, "archivo": archivo, "linea": num,
                            "escribe": bool(re.search(r"\bEscribe:\s*true", cuerpo))}
    for rel, lineas in sorted(textos.items()):
        for i, linea in enumerate(lineas, 1):
            hm = HANDLE_GO.search(linea)
            if not hm:
                continue
            bruta = hm[1].strip()
            partes = bruta.split(None, 1)
            if len(partes) == 2 and partes[0] in ("GET", "POST", "PUT", "PATCH", "DELETE"):
                metodo_h, ruta_h = partes[0], partes[1].strip()
            else:
                metodo_h, ruta_h = "HTTP", bruta
            fn_cruda = hm[2].strip()
            fm = re.match(r"^([\w.]+)", fn_cruda) if not fn_cruda.startswith("func") else None
            fn = fm[1] if fm and fm[1] not in ("nil", "true", "false") else None
            archivo, num = donde(fn, rel, i)
            salida.setdefault(ruta_h, {"metodo": metodo_h, "fn": fn, "archivo": archivo, "linea": num,
                                       "escribe": metodo_h in ("POST", "PUT", "PATCH", "DELETE")})
    for rel, lineas in sorted(textos.items()):
        idx = 0
        while idx < len(lineas):
            tm = TRIM_PREFIX_GO.search(lineas[idx])
            if not tm:
                idx += 1
                continue
            prefijo = tm[1]
            idx += 1
            while idx < len(lineas) and idx < len(lineas) and not re.search(r"\bswitch\b", lineas[idx]):
                if re.match(r"^\s*func\b", lineas[idx]):
                    break
                idx += 1
            if idx >= len(lineas) or not re.search(r"\bswitch\b", lineas[idx]):
                continue
            prof = lineas[idx].count("{") - lineas[idx].count("}")
            idx += 1
            caso_actual = None
            cuerpo_caso = []

            def cerrar_caso():
                if not caso_actual:
                    return
                accion_c, linea_c = caso_actual
                texto_c = "\n".join(cuerpo_caso)
                mm = METHOD_GO.search(texto_c)
                metodo_c = mm[1].upper() if mm else "HTTP"
                hm_c = HANDLER_CALL_GO.search(texto_c)
                fn_c = hm_c[1] if hm_c else None
                arch_c, num_c = donde(fn_c, rel, linea_c)
                salida.setdefault(prefijo + accion_c, {
                    "metodo": metodo_c, "fn": fn_c, "archivo": arch_c, "linea": num_c,
                    "escribe": metodo_c in ("POST", "PUT", "PATCH", "DELETE"),
                })

            while idx < len(lineas) and prof > 0:
                l_act = lineas[idx]
                if prof == 1:
                    cm = CASE_GO.match(l_act)
                    if cm:
                        cerrar_caso()
                        caso_actual = (cm[1], idx + 1)
                        cuerpo_caso = []
                    elif re.match(r"^\s*default\s*:", l_act):
                        cerrar_caso()
                        caso_actual = None
                        cuerpo_caso = []
                    elif caso_actual:
                        cuerpo_caso.append(l_act)
                elif caso_actual:
                    cuerpo_caso.append(l_act)
                prof += l_act.count("{") - l_act.count("}")
                idx += 1
            cerrar_caso()
    return salida


def esquemas_go(raiz, back):
    """Lista archivos .sql de un backend Go excluyendo carpetas ignoradas o de prueba."""
    carpeta = raiz / back
    salida = []
    for actual, subs, nombres in os.walk(str(carpeta)):
        subs[:] = [s for s in subs if not s.startswith(".") and s.lower() not in OMITIR and s.lower() != "testdata"]
        for n in nombres:
            if n.lower().endswith(".sql"):
                salida.append(Path(actual, n).relative_to(raiz).as_posix())
    return sorted(salida)


def relaciones(mapa, config, reparto, deps):
    """Datos de motor/relaciones.js: qué usa cada archivo del front, a qué rutas del back llama y dónde están."""
    raiz = (mapa / config["raiz"]).resolve()
    apps = reparto["apps"]
    propio = lambda rel: any(rel.startswith(a["id"] + "/") for a in apps)
    archivos = {}
    for rel in sorted(deps, key=lambda r: (propio(r), r)):  # primero lo compartido: define los data-slot
        texto = leer_codigo(raiz / rel)
        apis = set()
        for a, b in API_LLAMADA.findall(texto):
            if a:
                apis.add(a)
            elif b:
                apis.add(b[5:] if b.startswith("/api/") else b)
        archivos[rel] = {"usa": deps[rel], "api": sorted(apis),
                         "slots": sorted(set(SLOT.findall(texto)))}
    slots = {}
    for rel, info in archivos.items():
        for s in info["slots"]:
            slots.setdefault(s, rel)
    backs, salida_apps = {}, []
    for app in apps:
        partes = app["id"].split("/")
        back = next((d for d in ("/".join(partes[:i]) for i in range(len(partes), 0, -1))
                     if (raiz / d / "go.mod").is_file()), None)
        if back and back not in backs:
            backs[back] = rutas_go(raiz, back)
        salida_apps.append({"id": app["id"], "nombre": app["nombre"], "back": back})
    esquemas = {back: esquemas_go(raiz, back) for back in backs}
    return {"apps": salida_apps, "archivos": archivos, "slots": slots, "back": backs,
            "esquemas": esquemas, "rutas_app": config.get("rutas_app") or []}


# ---------------------------------------------------------------- comandos

def ficha(tipo, rel, nombre, cuerpo, variante):
    slug = re.sub(r"[^a-z0-9]+", "-", rel.lower()).strip("-")[-40:]
    ident = "auto-%s-%s-%s" % (tipo, slug, hashlib.sha1(rel.encode("utf-8")).hexdigest()[:8])
    return {"id": ident, "nombre": nombre, "origen": rel, "variantes": [{"nombre": variante, "html": cuerpo}]}


def muestra(nombre, valor):
    seguro = not re.search(r"https?:|//|javascript:", valor, re.I)
    fondo = "background:var(%s)" % nombre if seguro else ""
    visible = (valor if len(valor) <= 80 else valor[:77] + "...") if seguro else "(valor omitido)"
    return ('<div style="display:flex;gap:8px;align-items:center;margin:4px 0">'
            '<span style="width:24px;height:24px;border:1px solid;%s"></span>'
            "<code>%s</code><small>%s</small></div>" % (fondo, nombre, html.escape(visible)))


def pantalla_automatica(proyecto, componentes, tokens):
    items_comp = "".join(
        '<div style="border:1px solid var(--border-subtle);border-radius:var(--radius);padding:10px 12px;'
        'background:var(--bg-surface)"><strong>%s</strong><div><small style="color:var(--text-secondary)">%s</small></div></div>'
        % (html.escape(posixpath.splitext(posixpath.basename(r))[0]), html.escape(r))
        for r in componentes
    ) or "<p>No se detectaron componentes todavía.</p>"
    items_tok = "".join(
        '<div style="border:1px solid var(--border-subtle);border-radius:var(--radius);padding:10px 12px;'
        'background:var(--bg-surface)"><code>%s</code> <small>(%d variables)</small></div>'
        % (html.escape(r), len(pares))
        for r, pares in tokens.items()
    ) or "<p>No se detectaron archivos con variables CSS.</p>"
    cuerpo = (
        '<div style="display:grid;gap:14px" data-tab-grupo="auto">'
        '<div><h2 style="margin:0 0 4px">%s</h2>'
        '<p style="margin:0;color:var(--text-secondary)">Vista generada automáticamente. '
        'Crea tus pantallas en <code>pantallas/*.js</code> para recrear los módulos navegables.</p></div>'
        '<div style="display:flex;gap:8px;flex-wrap:wrap">'
        '<button type="button" class="ej-boton activo" data-tab="componentes">Componentes (%d)</button>'
        '<button type="button" class="ej-boton secundario" data-tab="tokens">Tokens CSS (%d)</button>'
        "</div>"
        '<div data-panel="componentes" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">%s</div>'
        '<div data-panel="tokens" hidden style="display:grid;gap:8px">%s</div>'
        "</div>"
    ) % (html.escape(proyecto), len(componentes), len(tokens), items_comp, items_tok)
    return {
        "id": "auto-inicio",
        "nombre": "Resumen detectado",
        "grupo": "Automático",
        "nota": "Generada automáticamente. Desaparece al añadir pantallas propias en pantallas/.",
        "html": cuerpo,
    }


def bloque(texto, nombre, lineas):
    patron = re.compile(r"(<!-- MAPA:%s -->).*?([ \t]*<!-- /MAPA:%s -->)" % (nombre, nombre), re.S)
    nl = "\r\n" if "\r\n" in texto else "\n"
    nuevo, n = patron.subn(lambda m: m[1] + nl + "".join(x + nl for x in lineas) + m[2], texto)
    if n != 1:
        raise Fallo("motor/index.html: se esperaba un bloque <!-- MAPA:%s --> ... <!-- /MAPA:%s -->" % (nombre, nombre))
    return nuevo


def foto(archivos):
    # CRLF normalizado: cambiar de sistema o de autocrlf no es un cambio de interfaz
    return {rel: hashlib.sha256(p.read_bytes().replace(b"\r\n", b"\n")).hexdigest() for rel, p in archivos.items()}


def actualizar(mapa):
    config = leer_config(mapa)
    archivos = archivos_interfaz(mapa, config)
    motor = mapa / "motor"
    index = leer(motor / "index.html")
    if config["tokens"] is None:
        tokens = {r: variables_css(p) for r, p in archivos.items() if r.lower().endswith(".css")}
        tokens = {r: v for r, v in tokens.items() if len(v) >= 3}
    else:
        rutas = [posixpath.normpath(r) for r in config["tokens"]]
        tokens = {r: variables_css(archivos[r]) for r in rutas if r in archivos}

    _, _, propios = revisar_modulos(mapa, [p for p in modulos(mapa) if not p.name.startswith("auto-")])
    cubiertos = {origen_de(o) for _, o in propios}
    usados = {o["id"] for _, o in propios}

    fichas_tokens = [
        ficha("tok", r, r, "".join(muestra(n, v) for n, v in pares.items()), "muestras")
        for r, pares in tokens.items() if pares and r not in cubiertos
    ]
    fichas_comp = []
    componentes_rel = []
    for rel in archivos:
        if rel.lower().endswith(COMPONENTES):
            componentes_rel.append(rel)
            if rel not in cubiertos:
                nombre = posixpath.splitext(posixpath.basename(rel))[0]
                cuerpo = ('<div style="border:1px dashed;padding:12px"><strong>%s</strong><br><small>%s</small>'
                          "<br><em>pendiente de dibujar</em></div>" % (html.escape(nombre), html.escape(rel)))
                fichas_comp.append(ficha("comp", rel, nombre, cuerpo, "pendiente"))

    # El bloque se calcula antes de escribir nada: un index.html sin marcadores no deja el mapa a medias
    bloque(bloque(index, "CSS", []), "OBJETOS", [])
    if "<!-- MAPA:PANTALLAS -->" in index:
        bloque(index, "PANTALLAS", [])

    for archivo, ident, titulo, fichas in (
            ("auto-00-tokens.js", "auto-tokens", "Tokens detectados", fichas_tokens),
            ("auto-90-componentes.js", "auto-componentes", "Componentes pendientes", fichas_comp)):
        destino = mapa / "objetos" / archivo
        fichas = [f for f in fichas if f["id"] not in usados]
        if fichas:
            modulo = {"id": ident, "nombre": titulo, "objetos": fichas}
            escribir(destino, "// Generado por mapa.py: no editar, se sobrescribe.\nMAPA.modulo(%s);\n"
                     % json.dumps(modulo, ensure_ascii=False, indent=1))
        elif destino.exists():
            destino.unlink()

    propios_pan = [p for p in pantallas(mapa) if not p.name.startswith("auto-")]
    auto_pan = mapa / "pantallas" / "auto-00-app.js"
    if propios_pan or config["url_app"]:  # con app en vivo, el resumen automático solo estorbaría
        if auto_pan.exists():
            auto_pan.unlink()
    else:
        pan = pantalla_automatica(config["proyecto"], componentes_rel, tokens)
        escribir(auto_pan, "// Generado por mapa.py: no editar, se sobrescribe.\nMAPA.pantalla(%s);\n"
                 % json.dumps(pan, ensure_ascii=False, indent=1))

    raiz = (mapa / config["raiz"]).resolve()
    enlaces = ['<link rel="stylesheet" href="%s">'
               % quote(Path(os.path.relpath(str(raiz / r), str(motor))).as_posix()) for r in tokens]
    scripts = ['<script src="../objetos/%s"></script>' % quote(p.name) for p in modulos(mapa)]
    index = bloque(bloque(index, "CSS", enlaces), "OBJETOS", scripts)
    if "<!-- MAPA:PANTALLAS -->" in index:
        scripts_pan = ['<script src="../pantallas/%s"></script>' % quote(p.name) for p in pantallas(mapa)]
        index = bloque(index, "PANTALLAS", scripts_pan)
    nombre = html.escape(config["proyecto"], quote=True)
    index = re.sub(r'(<html\b[^>]*?\sdata-proyecto=)"[^"]*"', lambda m: '%s"%s"' % (m[1], nombre), index, count=1)
    escribir(motor / "index.html", index)

    galerias_al_dia = armar_galerias(mapa, config)
    reparto = compartidos(mapa, config, archivos)
    deps = reparto.pop("_deps")
    galeria = config.get("galeria") or {}  # páginas propias que muestran piezas reales en Grupos
    for app in reparto["apps"]:
        if app["id"] in galeria.get("apps", {}):
            app["galeria"] = galeria["apps"][app["id"]]
    for elem in reparto["elementos"]:
        if elem["origen"] in galeria.get("piezas", []):
            elem["galeria"] = True
    escribir(motor / "compartidos.js",
             "// Generado por mapa.py: no editar, se sobrescribe.\nwindow.MAPA_COMPARTIDOS = %s;\n"
             % json.dumps(reparto, ensure_ascii=False, separators=(",", ":")))

    escribir(motor / "relaciones.js",
             "// Generado por mapa.py: no editar, se sobrescribe.\nwindow.MAPA_RELACIONES = %s;\n"
             % json.dumps(relaciones(mapa, config, reparto, deps), ensure_ascii=False, separators=(",", ":")))

    if not (motor / "estado.json").exists():
        escribir(motor / "estado.json", a_json({"archivos": foto(archivos)}))
    print("actualizar: %d CSS con tokens, %d componentes pendientes, %d pantallas"
          % (len(tokens), len(fichas_comp), len(pantallas(mapa))))
    return 0 if galerias_al_dia else 1


def validar(mapa):
    errores_obj, avisos_obj, objetos = revisar_modulos(mapa, modulos(mapa))
    errores_pan, avisos_pan, regs_pan = revisar_pantallas(mapa, pantallas(mapa))
    avisos_comp = []
    comp_js = mapa / "motor" / "compartidos.js"
    if comp_js.exists():
        try:
            crudo = leer(comp_js).split("window.MAPA_COMPARTIDOS = ", 1)[1].rstrip().rstrip(";")
            for elem in json.loads(crudo).get("elementos", []):
                if not elem.get("usos"):
                    avisos_comp.append("compartidos: sin uso en ninguna app: %s" % elem["origen"])
        except (IndexError, ValueError, KeyError, TypeError):
            pass
    errores = errores_obj + errores_pan
    avisos = avisos_obj + avisos_pan + avisos_comp
    for a in avisos:
        print("aviso: " + a)
    for e in errores:
        print("ERROR: " + e)
    total_pan = sum(1 for _, tipo, _ in regs_pan if tipo == "pantalla")
    print("validar: %d objetos, %d pantallas, %d errores, %d avisos"
          % (len(objetos), total_pan, len(errores), len(avisos)))
    return 1 if errores else 0


def cambios(mapa):
    ahora = foto(archivos_interfaz(mapa, leer_config(mapa)))
    antes = {}
    estado = mapa / "motor" / "estado.json"
    if estado.exists():
        try:
            antes = dict(json.loads(leer(estado))["archivos"])
        except (ValueError, KeyError, TypeError):
            raise Fallo("motor/estado.json dañado; regenéralo con: revisado")
    _, _, objetos = revisar_modulos(mapa, modulos(mapa))
    _, _, regs_pan = revisar_pantallas(mapa, pantallas(mapa))
    total = 0
    for rel in sorted(set(antes) | set(ahora)):
        if antes.get(rel) == ahora.get(rel):
            continue
        total += 1
        tipo = "nuevo" if rel not in antes else "borrado" if rel not in ahora else "modificado"
        ids = [o["id"] for _, o in objetos if origen_de(o) == rel]
        ids += [p["id"] for _, t, p in regs_pan if t == "pantalla" and origen_de(p) == rel]
        print("%s: %s -> %s" % (tipo, rel, ", ".join(ids) or "(sin objetos)"))
    print("cambios: %d archivos" % total)
    return 1 if total else 0


def revisado(mapa):
    archivos = archivos_interfaz(mapa, leer_config(mapa))
    escribir(mapa / "motor" / "estado.json", a_json({"archivos": foto(archivos)}))
    print("revisado: foto de %d archivos guardada" % len(archivos))
    return 0


def indice(mapa, filtro=None):
    """Consulta rápida de rutas de front, backend Go, dependencias y esquemas SQL sin escanear el repositorio."""
    rel_js = mapa / "motor" / "relaciones.js"
    if not rel_js.exists():
        raise Fallo("Falta motor/relaciones.js; ejecuta primero: actualizar")
    prefijo = "window.MAPA_RELACIONES = "
    crudo = leer(rel_js)
    if prefijo not in crudo:
        raise Fallo("motor/relaciones.js inválido; regenéralo con: actualizar")
    datos = json.loads(crudo.split(prefijo, 1)[1].rstrip().rstrip(";"))

    apps = datos.get("apps") or []
    archivos = datos.get("archivos") or {}
    slots = datos.get("slots") or {}
    back = datos.get("back") or {}
    esquemas = datos.get("esquemas") or {}
    rutas_app = datos.get("rutas_app") or []

    if not filtro:
        print("APPS:")
        for app in apps:
            print("  %s: front=%s | back=%s" % (app.get("nombre"), app.get("id"), app.get("back") or "-"))
        if rutas_app:
            print("RUTAS_APP:")
            for pref, arch in rutas_app:
                print("  %s -> %s" % (pref, arch))
        if esquemas:
            print("ESQUEMAS:")
            for b, lista in sorted(esquemas.items()):
                print("  %s: %s" % (b, ", ".join(lista) or "(ninguno)"))
        resumen_back = ", ".join("%s=%d" % (b, len(r)) for b, r in sorted(back.items()))
        print("TOTALES: %d archivos front, %d slots, rutas back (%s)"
              % (len(archivos), len(slots), resumen_back or "0"))
        print("Consulta puntual: python Map_editor/motor/mapa.py indice <filtro>")
        return 0

    q = filtro.strip().lower()
    front_hits = {}
    apis_relacionadas = set()
    for rel, info in sorted(archivos.items()):
        apis = info.get("api") or []
        usa = info.get("usa") or []
        if q in rel.lower() or any(q in a.lower() for a in apis) or any(q in u.lower() for u in usa):
            front_hits[rel] = info
            apis_relacionadas.update(apis)

    print("FRONT (%d):" % len(front_hits))
    for rel, info in front_hits.items():
        print("  %s" % rel)
        if info.get("usa"):
            print("    usa: %s" % ", ".join(info["usa"]))
        if info.get("api"):
            print("    api: %s" % ", ".join(info["api"]))

    back_hits = []
    for b, rutas in sorted(back.items()):
        for ruta, info in sorted(rutas.items()):
            fn = info.get("fn") or ""
            arch = info.get("archivo") or ""
            if (q in ruta.lower() or q in fn.lower() or q in arch.lower()
                    or ruta in apis_relacionadas):
                back_hits.append((b, ruta, info))

    print("BACK (%d):" % len(back_hits))
    for b, ruta, info in back_hits:
        fn_txt = " (%s)" % info["fn"] if info.get("fn") else ""
        print("  [%s] %s %s -> %s:%s%s"
              % (b, info.get("metodo"), ruta, info.get("archivo"), info.get("linea"), fn_txt))

    slot_hits = [(s, arch) for s, arch in sorted(slots.items()) if q in s.lower() or q in arch.lower()]
    if slot_hits:
        print("SLOTS (%d):" % len(slot_hits))
        for s, arch in slot_hits:
            print("  %s -> %s" % (s, arch))

    esq_hits = [(b, e) for b, lista in sorted(esquemas.items()) for e in lista if q in e.lower() or q in b.lower()]
    if esq_hits:
        print("ESQUEMAS (%d):" % len(esq_hits))
        for b, e in esq_hits:
            print("  [%s] %s" % (b, e))

    return 0


def abrir(mapa):
    leer_config(mapa)
    webbrowser.open((mapa / "motor" / "index.html").as_uri())
    return 0


def instalar(proyecto, carpeta):
    if (AQUI / "motor" / "mapa.json").exists():
        raise Fallo("instalar se ejecuta desde el repositorio (Plantilla/motor/mapa.py), no desde un mapa instalado")
    raiz = Path(proyecto).resolve()
    if not raiz.is_dir():
        raise Fallo("No existe la carpeta del proyecto: %s" % raiz)
    destino = (raiz / carpeta).resolve()
    if raiz not in destino.parents:
        raise Fallo("--carpeta debe quedar dentro del proyecto: %s" % carpeta)
    if destino.exists() and not destino.is_dir():
        raise Fallo("%s existe y no es una carpeta" % destino)
    nuevo = not (destino / "motor" / "mapa.json").exists()
    if nuevo and destino.exists() and any(destino.iterdir()):
        raise Fallo("%s no está vacía y no es un mapa (sin motor/mapa.json); no se toca nada" % destino)
    if not nuevo:
        leer_config(destino)

    copias = []
    for rel in MOTOR + PROPIOS + (EJEMPLOS if nuevo else ()):
        origen, final = AQUI / rel, destino / rel
        if not origen.is_file():
            raise Fallo("Plantilla incompleta: falta %s" % origen)
        if destino not in final.resolve().parents:
            raise Fallo("%s es un enlace que sale del mapa; no se toca nada" % final)
        if rel in MOTOR or not os.path.lexists(str(final)):
            copias.append((final, origen.read_bytes()))

    destino.mkdir(parents=True, exist_ok=True)
    if nuevo:  # primero: si algo falla a medias, reinstalar sigue reconociendo el mapa
        config = {"proyecto": raiz.name, "raiz": Path(os.path.relpath(str(raiz), str(destino))).as_posix(),
                  "tokens": None, "ignorar": [], "solo_lectura": True}
        escribir(destino / "motor" / "mapa.json", a_json(config))
    for final, datos in copias:
        if final.is_file() and final.read_bytes() == datos:
            continue
        final.parent.mkdir(parents=True, exist_ok=True)
        final.write_bytes(datos)
    print("%s en %s" % ("Instalado" if nuevo else "Motor actualizado", destino))
    return actualizar(destino)


def main(argv=None):
    for salida in (sys.stdout, sys.stderr):
        if hasattr(salida, "reconfigure"):
            salida.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(description="Mapa visual: instalación y mantenimiento")
    sub = parser.add_subparsers(dest="cmd")
    p = sub.add_parser("instalar", help="instala o actualiza el motor en un proyecto")
    p.add_argument("ruta")
    p.add_argument("--carpeta", default="Map_editor")
    comandos = {"actualizar": actualizar, "validar": validar, "cambios": cambios,
                "revisado": revisado, "abrir": abrir}
    for nombre in comandos:
        sub.add_parser(nombre)
    p_ind = sub.add_parser("indice", help="consulta rutas de front, back y esquemas SQL")
    p_ind.add_argument("filtro", nargs="?", default=None, help="texto para filtrar rutas, archivos o funciones")
    args = parser.parse_args(argv)
    try:
        if args.cmd == "instalar":
            return instalar(args.ruta, args.carpeta)
        if args.cmd == "indice":
            return indice(AQUI, args.filtro)
        if args.cmd:
            return comandos[args.cmd](AQUI)
        return max([actualizar(AQUI), validar(AQUI), cambios(AQUI)])
    except (Fallo, OSError) as e:
        print("ERROR: %s" % e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
