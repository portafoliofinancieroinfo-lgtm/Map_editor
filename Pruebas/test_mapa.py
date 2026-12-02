import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PLANTILLA, EJEMPLO = REPO / "Plantilla", REPO / "Ejemplo"
NODE = shutil.which("node")


class PruebaMapa(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.tmp = Path(temporal.name).resolve()
        # nombre con caracteres que obligan a escapar
        self.app = self.tmp / "Demo & 'app' ñ #1"
        shutil.copytree(str(EJEMPLO), str(self.app), ignore=shutil.ignore_patterns("Map_editor", "maps"))
        self.mapa = self.app / "Map_editor"

    def correr(self, *args, codigo=0, script=None):
        r = subprocess.run([sys.executable, str(script or self.mapa / "motor" / "mapa.py")] + list(args),
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           env=dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1"))
        salida = r.stdout.decode("utf-8")
        self.assertEqual(r.returncode, codigo, salida)
        return salida

    def instalar(self, *extra, codigo=0):
        return self.correr("instalar", str(self.app), *extra, codigo=codigo, script=PLANTILLA / "motor" / "mapa.py")

    def poner(self, ruta, texto):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_bytes(texto.encode("utf-8"))

    def modulo(self, nombre, ident, html="<b>x</b>", **extra):
        objeto = dict(id=ident, nombre="X", variantes=[{"nombre": "base", "html": html}], **extra)
        datos = {"id": "m-" + ident, "nombre": "M", "objetos": [objeto]}
        self.poner(self.mapa / "objetos" / nombre, "// mío\nMAPA.modulo(%s);\n" % json.dumps(datos))

    def pantalla(self, nombre, ident, html="<p>hola</p>", **extra):
        datos = dict(id=ident, nombre="Pantalla " + ident, html=html, **extra)
        self.poner(self.mapa / "pantallas" / nombre, "// mía\nMAPA.pantalla(%s);\n" % json.dumps(datos))

    def test_instalacion(self):
        self.instalar()
        self.assertEqual(sorted(p.name for p in self.mapa.iterdir()), ["Abrir mapa.exe", "motor", "objetos", "pantallas"])
        for rel in ("Abrir mapa.exe", "motor/index.html", "motor/lienzo.js", "motor/lienzo.css", "motor/tokens.css",
                    "motor/estilos.css", "motor/mapa.py", "motor/AGENTES.md", "motor/mapa.json", "motor/estado.json",
                    "objetos/objetos.css", "objetos/01-ejemplo.js", "objetos/auto-00-tokens.js",
                    "objetos/auto-90-componentes.js", "pantallas/00-app.js", "pantallas/01-plantas.js",
                    "pantallas/02-riego.js", "pantallas/03-ajustes.js"):
            self.assertTrue((self.mapa / rel).is_file(), rel)
        self.assertFalse((self.mapa / "pantallas" / "auto-00-app.js").exists())
        config = json.loads((self.mapa / "motor" / "mapa.json").read_text(encoding="utf-8"))
        self.assertEqual((config["raiz"], config["proyecto"]), ("..", self.app.name))
        index = (self.mapa / "motor" / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-proyecto="Demo &amp; &#x27;app&#x27; ñ #1"', index)
        self.assertRegex(index, r'(?s)<!-- MAPA:CSS -->.*href="\.\./\.\./src/tokens\.css".*<!-- /MAPA:CSS -->')
        scripts = re.findall(r'<script src="\.\./objetos/([^"]+)">', index)
        self.assertEqual(scripts, sorted(p.name for p in (self.mapa / "objetos").glob("*.js")))
        scripts_pan = re.findall(r'<script src="\.\./pantallas/([^"]+)">', index)
        self.assertEqual(scripts_pan, sorted(p.name for p in (self.mapa / "pantallas").glob("*.js")))
        self.correr("validar")
        self.correr("cambios")
        self.correr()  # sin argumentos
        antes = (self.mapa / "motor" / "index.html").read_bytes()
        self.correr("actualizar")
        self.assertEqual((self.mapa / "motor" / "index.html").read_bytes(), antes)

    def test_carpeta_anidada_y_css_codificado(self):
        self.poner(self.app / "src" / 'raro #%.css', ":root{--a:1;--b:url(https://x.invalid/a);--c:'<script>'}")
        self.instalar("--carpeta", "docs/mapa visual")
        self.mapa = self.app / "docs" / "mapa visual"
        self.assertEqual(json.loads((self.mapa / "motor" / "mapa.json").read_text(encoding="utf-8"))["raiz"], "../..")
        self.assertIn('href="../../../src/raro%20%23%25.css"', (self.mapa / "motor" / "index.html").read_text(encoding="utf-8"))
        self.correr("validar")  # los valores hostiles quedan saneados
        auto = (self.mapa / "objetos" / "auto-00-tokens.js").read_text(encoding="utf-8")
        self.assertNotIn("<script>", auto)
        self.assertNotIn("x.invalid", auto)

    def test_modulo_invalido(self):
        self.instalar()
        malos = ["<script>x()</script>", '<img src="//x.invalid/a.png">', '<b onclick="x()">',
                 '<a href="java&#9;script:x()">', "<i style=\"background:url('http://x.invalid')\">",
                 "<iframe></iframe>",
                 '<noscript><p title="</noscript><img src=x onerror=x()>"></p></noscript>',
                 "<i style=\"background-image:image-set('http://x.invalid/a' 1x)\">",
                 '<svg><set attributeName="href" to="http://x.invalid"/></svg>']
        for i, html in enumerate(malos):
            self.modulo("10-malo.js", "malo-%d" % i, html)
            self.assertIn("malo-%d" % i, self.correr("validar", codigo=1))
        self.modulo("10-malo.js", "texto", "<p>onclick= javascript no es atributo</p>")
        self.correr("validar")
        self.modulo("11-repetido.js", "texto")
        self.assertIn("repetido", self.correr("validar", codigo=1))
        self.poner(self.mapa / "objetos" / "11-repetido.js", 'MAPA.modulo({"id":"a",});')
        self.assertIn("11-repetido.js", self.correr("validar", codigo=1))
        (self.mapa / "objetos" / "11-repetido.js").write_bytes(b"// \xf1\n")
        self.assertIn("UTF-8", self.correr("validar", codigo=1))
        self.modulo("11-repetido.js", "fuera", origen="../secreto.css")
        self.correr("validar", codigo=1)
        self.modulo("11-repetido.js", "perdido", origen="src/no-existe.jsx")
        self.assertIn("aviso", self.correr("validar"))

    def test_pantallas_auto_y_validacion(self):
        self.instalar()
        for f in (self.mapa / "pantallas").glob("*.js"):
            f.unlink()
        self.correr("actualizar")
        auto_pan = self.mapa / "pantallas" / "auto-00-app.js"
        self.assertTrue(auto_pan.is_file())
        self.correr("validar")

        # Al agregar una pantalla propia, desaparece auto-00-app.js
        self.pantalla("10-propia.js", "ventas", "<button data-ir='ventas'>Ventas</button>",
                      origen="src/components/Boton.jsx",
                      dialogos=[{"id": "d1", "nombre": "Detalle", "html": "<p>ok</p>"}])
        self.correr("actualizar")
        self.assertFalse(auto_pan.exists())
        self.correr("validar")

        # Errores en pantalla, diálogo, marco de app e IDs repetidos
        self.pantalla("11-mala.js", "ventas", "<script>x()</script>")
        salida = self.correr("validar", codigo=1)
        self.assertIn("repetido", salida)
        self.assertIn("etiqueta <script> prohibida", salida)
        self.pantalla("11-mala.js", "otra", "<p>ok</p>",
                      dialogos=[{"id": "d1", "nombre": "Dup", "html": '<img src="https://x.invalid/a.png">'}])
        salida = self.correr("validar", codigo=1)
        self.assertIn("diálogo 'd1' repetido", salida)
        self.assertIn("recurso remoto", salida)
        self.poner(self.mapa / "pantallas" / "11-mala.js", 'MAPA.app({"marco": "<iframe/>"});\n')
        self.assertIn("marco:", self.correr("validar", codigo=1))

    def test_cambios_y_revisado(self):
        componente = self.app / "src" / "Prueba.jsx"
        self.poner(componente, "export default 1\n")
        self.poner(self.app / "node_modules" / "Ajeno.jsx", "x")
        self.poner(self.app / ".env", "CLAVE=1")
        self.instalar()
        auto = self.mapa / "objetos" / "auto-90-componentes.js"
        self.assertIn("src/Prueba.jsx", auto.read_text(encoding="utf-8"))
        self.assertNotIn("Ajeno", auto.read_text(encoding="utf-8"))
        self.modulo("10-mio.js", "mi-boton", origen="src/Prueba.jsx")
        self.pantalla("10-vista.js", "vista-prueba", origen="src/Prueba.jsx")
        self.correr("actualizar")
        self.assertNotIn("src/Prueba.jsx", auto.read_text(encoding="utf-8") if auto.exists() else "")
        self.poner(componente, "export default 1\r\n")  # solo cambia el fin de línea
        self.correr("cambios")
        self.poner(componente, "export default 2\n")
        self.poner(self.app / "src" / "Otro.vue", "<template/>")
        self.correr("actualizar")  # no toca la foto
        salida = self.correr("cambios", codigo=1)
        self.assertIn("modificado: src/Prueba.jsx -> mi-boton, vista-prueba", salida)
        self.assertIn("nuevo: src/Otro.vue", salida)
        self.correr("revisado")
        self.correr("cambios")
        componente.unlink()
        self.assertIn("borrado: src/Prueba.jsx", self.correr("cambios", codigo=1))

    def test_reinstalar_no_pisa(self):
        self.instalar()
        self.modulo("10-mio.js", "mio")
        self.pantalla("10-mia.js", "mia")
        propios = ["objetos/10-mio.js", "pantallas/10-mia.js", "motor/estilos.css", "motor/tokens.css",
                   "objetos/objetos.css", "motor/mapa.json"]
        for rel in propios[2:5]:
            self.poner(self.mapa / rel, "/* mío */\n")
        index = self.mapa / "motor" / "index.html"
        self.poner(index, index.read_text(encoding="utf-8").replace("</body>", "<!-- nota mía --></body>"))
        antes = {rel: (self.mapa / rel).read_bytes() for rel in propios}
        (self.mapa / "objetos" / "01-ejemplo.js").unlink()
        (self.mapa / "pantallas" / "01-plantas.js").unlink()
        self.poner(self.mapa / "motor" / "lienzo.js", "roto")
        self.instalar()
        self.assertEqual({rel: (self.mapa / rel).read_bytes() for rel in propios}, antes)
        self.assertIn("nota mía", index.read_text(encoding="utf-8"))
        self.assertIn("../objetos/10-mio.js", index.read_text(encoding="utf-8"))
        self.assertIn("../pantallas/10-mia.js", index.read_text(encoding="utf-8"))
        self.assertFalse((self.mapa / "objetos" / "01-ejemplo.js").exists())
        self.assertFalse((self.mapa / "pantallas" / "01-plantas.js").exists())
        self.assertEqual((self.mapa / "motor" / "lienzo.js").read_bytes(), (PLANTILLA / "motor" / "lienzo.js").read_bytes())
        # index.html sin marcadores o no UTF-8: se informa y no se reescribe
        for contenido in (b"<html></html>", b"<html>\xf1</html>"):
            index.write_bytes(contenido)
            self.correr("actualizar", codigo=2)
            self.assertEqual(index.read_bytes(), contenido)

    def test_no_toca_lo_ajeno(self):
        self.poner(self.mapa / "notas.txt", "mío")
        self.instalar(codigo=2)
        self.assertEqual([p.name for p in self.mapa.iterdir()], ["notas.txt"])
        for carpeta in ("..", ".", "../fuera", str(self.tmp / "fuera")):
            self.instalar("--carpeta", carpeta, codigo=2)
        self.assertEqual([p.name for p in self.tmp.iterdir()], [self.app.name])
        self.assertFalse((self.app / "motor" / "mapa.json").exists())

    def test_raiz_absoluta_y_csp(self):
        self.instalar()
        index = (self.mapa / "motor" / "index.html").read_text(encoding="utf-8")
        self.assertIn("script-src-attr 'none'", index)
        self.assertIn("frame-src 'self'", index)
        for raiz in ("/fuera", "C:fuera", "\\fuera"):
            self.poner(self.mapa / "motor" / "mapa.json", json.dumps({"proyecto": "x", "raiz": raiz}))
            self.correr("actualizar", codigo=2)

    def test_url_app_en_mapa_json(self):
        self.instalar()
        for buena in ("http://127.0.0.1:8080", "http://localhost:3000"):
            self.poner(self.mapa / "motor" / "mapa.json", json.dumps({"proyecto": "x", "raiz": "..", "url_app": buena}))
            self.correr("actualizar")
        for mala in ("https://externo.invalid", "http://192.168.1.5:8080", "http://127.0.0.1:8080/sub"):
            self.poner(self.mapa / "motor" / "mapa.json", json.dumps({"proyecto": "x", "raiz": "..", "url_app": mala}))
            self.correr("actualizar", codigo=2)

    @unittest.skipUnless(NODE, "sin node en PATH")
    def test_javascript(self):
        self.instalar()
        subprocess.run([NODE, "--check", str(self.mapa / "motor" / "lienzo.js")], check=True)
        carga = ("const fs=require('fs'),do_=process.argv[1],dp=process.argv[2];let n=0;"
                 "const m={modulo(){n++},pantalla(){n++},app(){n++}};"
                 "for(const d of [do_,dp])"
                 "for(const f of fs.readdirSync(d).filter(f=>f.endsWith('.js')))"
                 "new Function('MAPA',fs.readFileSync(d+'/'+f,'utf8'))(m);"
                 "if(!n)process.exit(1)")
        subprocess.run([NODE, "-e", carga, str(self.mapa / "objetos"), str(self.mapa / "pantallas")], check=True)


if __name__ == "__main__":
    unittest.main()
