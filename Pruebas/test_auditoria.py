import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Plantilla" / "motor"))
import mapa  # noqa: E402


def crear_proyecto_dos_apps(raiz: Path):
    """Crea un proyecto mínimo en temp con 2 apps (alfa y beta) y una carpeta compartida ui."""
    (raiz / "ui").mkdir(parents=True)
    (raiz / "ui" / "dialog.tsx").write_text(
        'export function Dialog({ children }: { children: any }) { return <div data-slot="dialog">{children}</div> }\n',
        encoding="utf-8",
    )
    (raiz / "ui" / "label.tsx").write_text(
        'export function Label({ children }: { children: any }) { return <label data-slot="label">{children}</label> }\n',
        encoding="utf-8",
    )

    for nombre, uso_tw, con_revert, fuente, usa_label in (
        ("alfa", '@import "tailwindcss";\n', False, "Inter", True),
        ("beta", '@import "tailwindcss/theme.css";\n@import "tailwindcss/utilities.css";\n', True, "Roboto", False),
    ):
        app = raiz / "apps" / nombre
        app.mkdir(parents=True)
        (app / "package.json").write_text(json.dumps({"name": nombre}), encoding="utf-8")
        (app / "tsconfig.json").write_text(
            json.dumps({"compilerOptions": {"paths": {"@ui/*": ["../../ui/*"]}}}),
            encoding="utf-8",
        )
        (app / "index.html").write_text(
            f'<!doctype html><html><head>'
            f'<link href="https://fonts.googleapis.com/css2?family={fuente}:wght@400;600&display=swap" rel="stylesheet">'
            f'</head><body><div id="root"></div></body></html>\n',
            encoding="utf-8",
        )
        css = uso_tw + ("@layer utilities { label[data-slot=\"label\"] { all: revert-layer; } }\n" if con_revert else "")
        css += "button { border: 1px solid red; }\n" if nombre == "beta" else ""
        css += "#vivo { color: blue; }\n.usada { padding: 4px; }\n.muerta { margin: 9px; }\n#fantasma { display: none; }\n"
        (app / "estilo.css").write_text(css, encoding="utf-8")

        imp_label = 'import { Label } from "@ui/label";\n' if usa_label else ""
        etq_label = "<Label>Nombre</Label>" if usa_label else "<label>Nombre</label>"
        cuerpo_jsx = "\n".join(
            [
                f'<section className="usada" id="vivo">',
                '  <header className="titulo-card"><h2>Empresa</h2></header>',
                '  <div className="fila-campo"><span>NIT</span><input name="nit" /></div>',
                '  <div className="fila-campo"><span>Correo</span><input name="correo" /></div>',
                '  <div className="fila-campo"><span>Tel</span><input name="tel" /></div>',
                '  <div className="fila-campo"><span>Dir</span><input name="dir" /></div>',
                '  <div className="fila-campo"><span>Ciudad</span><input name="ciudad" /></div>',
                f'  {etq_label}',
                '  <footer><button type="button">Guardar</button></footer>',
                '</section>',
            ]
        )
        (app / "Inicio.tsx").write_text(
            'import { Dialog } from "@ui/dialog";\n'
            + imp_label
            + f"export function TarjetaEmpresa() {{\n  return (\n    <Dialog>\n{cuerpo_jsx}\n    </Dialog>\n  )\n}}\n",
            encoding="utf-8",
        )

    destino_mapa = raiz / "Map_editor"
    (destino_mapa / "motor").mkdir(parents=True)
    (destino_mapa / "objetos").mkdir(parents=True)
    (destino_mapa / "pantallas").mkdir(parents=True)
    (destino_mapa / "motor" / "mapa.json").write_text(
        json.dumps({"proyecto": "DEMO", "raiz": "..", "tokens": None, "ignorar": []}),
        encoding="utf-8",
    )
    (destino_mapa / "motor" / "index.html").write_text(
        '<html data-proyecto="DEMO"><head><!-- MAPA:CSS --><!-- /MAPA:CSS --></head>'
        '<body><!-- MAPA:OBJETOS --><!-- /MAPA:OBJETOS --><!-- MAPA:PANTALLAS --><!-- /MAPA:PANTALLAS --></body></html>\n',
        encoding="utf-8",
    )
    return destino_mapa


class Auditoria(unittest.TestCase):
    def test_paridad_duplicados_css_muerto_usos_y_verificar(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp).resolve()
            destino = crear_proyecto_dos_apps(raiz)

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                self.assertEqual(mapa.paridad(destino), 0)
            out_par = buf.getvalue()
            self.assertIn("[alfa] tailwind: completo (preflight)", out_par)
            self.assertIn("[beta] tailwind: sin preflight | revert-layer: 1 | selectores globales: 1", out_par)
            self.assertIn("AVISO: las apps no cargan las mismas fuentes.", out_par)
            self.assertIn("ui/label.tsx -> usa: [alfa] | falta en: [beta]", out_par)

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                self.assertEqual(mapa.duplicados(destino), 0)
            out_dup = buf.getvalue()
            self.assertIn("TarjetaEmpresa ->", out_dup)
            self.assertIn("apps/alfa/Inicio.tsx <-> apps/beta/Inicio.tsx", out_dup)

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                self.assertEqual(mapa.css_muerto(destino), 0)
            out_css = buf.getvalue()
            self.assertIn(".muerta", out_css)
            self.assertIn("#fantasma", out_css)
            self.assertNotIn(".usada", out_css)
            self.assertNotIn("#vivo", out_css)

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                self.assertEqual(mapa.usos(destino, "label"), 0)
            out_usos = buf.getvalue()
            self.assertIn("ui/label.tsx", out_usos)
            self.assertIn("[alfa] directo: apps/alfa/Inicio.tsx", out_usos)
            self.assertIn("[beta] (sin uso)", out_usos)
            self.assertIn("[beta] 1 ocurrencia(s) en 1 archivo(s)", out_usos)

            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                self.assertEqual(mapa.verificar(destino), 0)
            out_ver = buf.getvalue()
            self.assertIn("[OK] actualizar", out_ver)
            self.assertIn("[OK] validar", out_ver)


if __name__ == "__main__":
    unittest.main()
