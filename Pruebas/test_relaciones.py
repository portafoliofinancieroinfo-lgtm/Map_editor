import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Plantilla" / "motor"))
import mapa  # noqa: E402


class Relaciones(unittest.TestCase):
    def test_rutas_go_y_llamadas_del_front(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp).resolve()
            (raiz / "app" / "Go" / "Ui").mkdir(parents=True)
            (raiz / "app" / "Go" / "go.mod").write_text("module x\n")
            (raiz / "app" / "Go" / "Ui" / "rutas.go").write_text(
                'package ui\n\nvar Rutas = map[string]ruta{\n'
                '\t"inicio": {"GET", false, inicio},\n'
                '\t"enviar": {Metodo: "POST", Fn: enviar, Escribe: true}, // escribe\n'
                '\t"latido": {"GET", false, func(*S, x) (any, error) { return nil, nil }},\n}\n\n'
                'func inicio(s *S) {}\n\nfunc (s *S) enviar() {}\n')
            rutas = mapa.rutas_go(raiz, "app/Go")
            self.assertEqual(rutas["inicio"], {"metodo": "GET", "fn": "inicio", "archivo": "app/Go/Ui/rutas.go",
                                               "linea": 9, "escribe": False})
            self.assertEqual((rutas["enviar"]["linea"], rutas["enviar"]["escribe"]), (11, True))
            self.assertEqual((rutas["latido"]["fn"], rutas["latido"]["linea"]), (None, 6))

            web = raiz / "app" / "Go" / "Ui" / "web"
            web.mkdir()
            (web / "Inicio.tsx").write_text(
                "const r = await api<Datos>('inicio')\nfetch(base() + \"/api/enviar\")\n"
                "<div data-slot=\"tarjeta\" />\nq('[data-slot=\"otro\"]')\n")
            reparto = {"apps": [{"id": "app/Go/Ui/web", "nombre": "App"}]}
            r = mapa.relaciones(raiz / "mapa", {"raiz": ".."}, reparto, {"app/Go/Ui/web/Inicio.tsx": []})
            self.assertEqual(r["archivos"]["app/Go/Ui/web/Inicio.tsx"]["api"], ["enviar", "inicio"])
            self.assertEqual(r["slots"], {"tarjeta": "app/Go/Ui/web/Inicio.tsx"})
            self.assertEqual(r["apps"][0]["back"], "app/Go")
            self.assertIn("inicio", r["back"]["app/Go"])


if __name__ == "__main__":
    unittest.main()
