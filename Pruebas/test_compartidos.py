import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLANTILLA = Path(__file__).resolve().parent.parent / "Plantilla"


class PruebaCompartidos(unittest.TestCase):
    def test_alias_barril_via_y_sin_uso(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        raiz = Path(temporal.name).resolve()
        tsconfig = '{\n // alias\n "compilerOptions": {"paths": {"@/*": ["./src/*"], "@d/*": ["../../lib/*"],},},\n}\n'
        for rel, texto in {
            "apps/uno/package.json": '{"name": "app-uno"}',
            "apps/uno/tsconfig.app.json": tsconfig,
            "apps/uno/src/a.tsx": "import { Dialog, type X } from '@d/ui'\n// import '@d/ui/suelto'\nimport 'react'\n",
            "apps/uno/src/e.css": '@import "../../../lib/tokens.css";\n',
            "apps/uno/src/propio.ts": "export const p = 1\n",
            "apps/dos/package.json": "{}",
            "apps/dos/b.ts": "const c = import('../uno/src/propio')\nexport { Button } from '../../lib/ui'\n",
            "apps/tres/package.json": "{}",
            "lib/ui/index.ts": 'export { Button } from "./button"\nexport * from "./dialog"\nexport * from "./suelto"\n',
            "lib/ui/button.tsx": "import { Dialog } from './dialog'\nexport function Button() {}\n",
            "lib/ui/dialog.tsx": "import { Button } from '@d/ui/button'\nexport const Dialog = 1\nexport type X = 1\n",
            "lib/ui/suelto.tsx": "export const Suelto = 1\n",
            "lib/ui/button.test.tsx": "",
            "lib/tipos.d.ts": "",
            "lib/tokens.css": ":root{}",
        }.items():
            (raiz / rel).parent.mkdir(parents=True, exist_ok=True)
            (raiz / rel).write_text(texto, encoding="utf-8")
        r = subprocess.run([sys.executable, str(PLANTILLA / "motor" / "mapa.py"), "instalar", str(raiz)],
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"))
        self.assertEqual(r.returncode, 0, r.stdout)
        texto = (raiz / "Map_editor" / "motor" / "compartidos.js").read_text(encoding="utf-8")
        datos = json.loads(texto.split("window.MAPA_COMPARTIDOS = ", 1)[1].rstrip().rstrip(";"))
        self.assertEqual(datos["apps"], [{"id": "apps/dos", "nombre": "dos"}, {"id": "apps/tres", "nombre": "tres"},
                                         {"id": "apps/uno", "nombre": "app-uno"}])
        usos = {e["origen"]: e["usos"] for e in datos["elementos"]}
        self.assertEqual(sorted(usos), ["apps/uno/src/propio.ts", "lib/tokens.css", "lib/ui/button.tsx",
                                        "lib/ui/dialog.tsx", "lib/ui/suelto.tsx"])
        self.assertEqual(usos["lib/ui/dialog.tsx"]["apps/uno"],
                         {"directo": ["apps/uno/src/a.tsx"], "via": ["lib/ui/button.tsx"]})
        self.assertEqual(usos["lib/ui/button.tsx"]["apps/uno"], {"directo": [], "via": ["lib/ui/dialog.tsx"]})
        self.assertEqual(usos["lib/ui/button.tsx"]["apps/dos"]["directo"], ["apps/dos/b.ts"])
        self.assertEqual(usos["apps/uno/src/propio.ts"], {"apps/dos": {"directo": ["apps/dos/b.ts"], "via": []}})
        self.assertEqual(list(usos["lib/tokens.css"]), ["apps/uno"])
        self.assertEqual(usos["lib/ui/suelto.tsx"], {})


if __name__ == "__main__":
    unittest.main()
