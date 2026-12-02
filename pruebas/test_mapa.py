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
PLANTILLA, EJEMPLO = REPO / "plantilla", REPO / "ejemplo"
NODE = shutil.which("node")


class PruebaMapa(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.tmp = Path(temporal.name).resolve()
        # nombre con caracteres que obligan a escapar
        self.app = self.tmp / "Demo & 'app' ñ #1"
        shutil.copytree(str(EJEMPLO), str(self.app), ignore=shutil.ignore_patterns("maps"))
        self.mapa = self.app / "maps"

    def correr(self, *args, codigo=0, script=None):
        r = subprocess.run([sys.executable, str(script or self.mapa / "mapa.py")] + list(args),
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           env=dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1"))
        salida = r.stdout.decode("utf-8")
        self.assertEqual(r.returncode, codigo, salida)
        return salida

    def instalar(self, *extra, codigo=0):
        return self.correr("instalar", str(self.app), *extra, codigo=codigo, script=PLANTILLA / "mapa.py")

    def poner(self, ruta, texto):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_bytes(texto.encode("utf-8"))

    def modulo(self, nombre, ident, html="<b>x</b>", **extra):
        objeto = dict(id=ident, nombre="X", variantes=[{"nombre": "base", "html": html}], **extra)
        datos = {"id": "m-" + ident, "nombre": "M", "objetos": [objeto]}
        self.poner(self.mapa / "objetos" / nombre, "// mío\nMAPA.modulo(%s);\n" % json.dumps(datos))

    def test_instalacion(self):
        self.instalar()
        for rel in ("index.html", "lienzo.js", "lienzo.css", "tokens.css", "estilos.css", "mapa.py",
                    "AGENTES.md", "Abrir mapa.bat", "mapa.json", "estado.json", "objetos/objetos.css",
                    "objetos/01-ejemplo.js", "objetos/auto-00-tokens.js", "objetos/auto-90-componentes.js"):
            self.assertTrue((self.mapa / rel).is_file(), rel)
        config = json.loads((self.mapa / "mapa.json").read_text(encoding="utf-8"))
        self.assertEqual((config["raiz"], config["proyecto"]), ("..", self.app.name))
        index = (self.mapa / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-proyecto="Demo &amp; &#x27;app&#x27; ñ #1"', index)
        self.assertRegex(index, r'(?s)<!-- MAPA:CSS -->.*href="\.\./src/tokens\.css".*<!-- /MAPA:CSS -->')
        scripts = re.findall(r'<script src="objetos/([^"]+)">', index)
        self.assertEqual(scripts, sorted(p.name for p in (self.mapa / "objetos").glob("*.js")))
        self.correr("validar")
        self.correr("cambios")
        self.correr()  # sin argumentos
        antes = (self.mapa / "index.html").read_bytes()
        self.correr("actualizar")
        self.assertEqual((self.mapa / "index.html").read_bytes(), antes)

    def test_carpeta_anidada_y_css_codificado(self):
        self.poner(self.app / "src" / 'raro #%.css', ":root{--a:1;--b:url(https://x.invalid/a);--c:'<script>'}")
        self.instalar("--carpeta", "docs/mapa visual")
        self.mapa = self.app / "docs" / "mapa visual"
        self.assertEqual(json.loads((self.mapa / "mapa.json").read_text(encoding="utf-8"))["raiz"], "../..")
        self.assertIn('href="../../src/raro%20%23%25.css"', (self.mapa / "index.html").read_text(encoding="utf-8"))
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
        self.correr("actualizar")
        self.assertNotIn("src/Prueba.jsx", auto.read_text(encoding="utf-8") if auto.exists() else "")
        self.poner(componente, "export default 1\r\n")  # solo cambia el fin de línea
        self.correr("cambios")
        self.poner(componente, "export default 2\n")
        self.poner(self.app / "src" / "Otro.vue", "<template/>")
        self.correr("actualizar")  # no toca la foto
        salida = self.correr("cambios", codigo=1)
        self.assertIn("modificado: src/Prueba.jsx -> mi-boton", salida)
        self.assertIn("nuevo: src/Otro.vue", salida)
        self.correr("revisado")
        self.correr("cambios")
        componente.unlink()
        self.assertIn("borrado: src/Prueba.jsx", self.correr("cambios", codigo=1))

    def test_reinstalar_no_pisa(self):
        self.instalar()
        self.modulo("10-mio.js", "mio")
        propios = ["objetos/10-mio.js", "estilos.css", "tokens.css", "objetos/objetos.css", "mapa.json"]
        for rel in propios[1:4]:
            self.poner(self.mapa / rel, "/* mío */\n")
        index = self.mapa / "index.html"
        self.poner(index, index.read_text(encoding="utf-8").replace("</body>", "<!-- nota mía --></body>"))
        antes = {rel: (self.mapa / rel).read_bytes() for rel in propios}
        (self.mapa / "objetos" / "01-ejemplo.js").unlink()
        self.poner(self.mapa / "lienzo.js", "roto")
        self.instalar()
        self.assertEqual({rel: (self.mapa / rel).read_bytes() for rel in propios}, antes)
        self.assertIn("nota mía", index.read_text(encoding="utf-8"))
        self.assertIn("objetos/10-mio.js", index.read_text(encoding="utf-8"))
        self.assertFalse((self.mapa / "objetos" / "01-ejemplo.js").exists())
        self.assertEqual((self.mapa / "lienzo.js").read_bytes(), (PLANTILLA / "lienzo.js").read_bytes())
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
        self.assertFalse((self.app / "mapa.json").exists())

    def test_raiz_absoluta_y_csp(self):
        self.instalar()
        self.assertIn("script-src-attr 'none'", (self.mapa / "index.html").read_text(encoding="utf-8"))
        for raiz in ("/fuera", "C:fuera", "\fuera"):
            self.poner(self.mapa / "mapa.json", json.dumps({"proyecto": "x", "raiz": raiz}))
            self.correr("actualizar", codigo=2)

    @unittest.skipUnless(NODE, "sin node en PATH")
    def test_javascript(self):
        self.instalar()
        subprocess.run([NODE, "--check", str(self.mapa / "lienzo.js")], check=True)
        carga = ("const fs=require('fs'),d=process.argv[1];let n=0;"
                 "for(const f of fs.readdirSync(d).filter(f=>f.endsWith('.js')))"
                 "new Function('MAPA',fs.readFileSync(d+'/'+f,'utf8'))({modulo(){n++}});"
                 "if(!n)process.exit(1)")
        subprocess.run([NODE, "-e", carga, str(self.mapa / "objetos")], check=True)


if __name__ == "__main__":
    unittest.main()
