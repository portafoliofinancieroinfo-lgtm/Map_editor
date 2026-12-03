import contextlib
import io
import json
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
            (raiz / "app" / "Go" / "esquema.sql").write_text("CREATE TABLE t (id INTEGER);\n")
            (raiz / "app" / "Go" / "Ui" / "rutas.go").write_text(
                'package ui\n\nvar Rutas = map[string]ruta{\n'
                '\t"inicio": {"GET", false, inicio},\n'
                '\t"enviar": {Metodo: "POST", Fn: enviar, Escribe: true}, // escribe\n'
                '\t"latido": {"GET", false, func(*S, x) (any, error) { return nil, nil }},\n}\n\n'
                'func registrar(mux *http.ServeMux, s *S) {\n'
                '\tmux.HandleFunc("POST /cuenta/api/entrar", s.entrar)\n'
                '}\n\n'
                'func (s *S) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n'
                '\taccion := strings.TrimPrefix(r.URL.Path, "/cuenta/api/")\n'
                '\tswitch accion {\n'
                '\tcase "preferencias":\n'
                '\t\tif r.Method != http.MethodPost {\n'
                '\t\t\treturn\n'
                '\t\t}\n'
                '\t\ts.handlePreferencias(w, r)\n'
                '\t}\n'
                '}\n\n'
                'func inicio(s *S) {}\n\nfunc (s *S) enviar() {}\n\n'
                'func (s *S) entrar() {}\n\nfunc (s *S) handlePreferencias(w http.ResponseWriter, r *http.Request) {}\n')
            rutas = mapa.rutas_go(raiz, "app/Go")
            self.assertEqual(rutas["inicio"], {"metodo": "GET", "fn": "inicio", "archivo": "app/Go/Ui/rutas.go",
                                               "linea": 24, "escribe": False})
            self.assertEqual((rutas["enviar"]["linea"], rutas["enviar"]["escribe"]), (26, True))
            self.assertEqual((rutas["latido"]["fn"], rutas["latido"]["linea"]), (None, 6))
            self.assertEqual(rutas["/cuenta/api/entrar"], {
                "metodo": "POST", "fn": "s.entrar", "archivo": "app/Go/Ui/rutas.go",
                "linea": 28, "escribe": True,
            })
            self.assertEqual(rutas["/cuenta/api/preferencias"], {
                "metodo": "POST", "fn": "s.handlePreferencias", "archivo": "app/Go/Ui/rutas.go",
                "linea": 30, "escribe": True,
            })

            web = raiz / "app" / "Go" / "Ui" / "web"
            web.mkdir()
            (web / "Inicio.tsx").write_text(
                "const r = await api<Datos>('inicio')\nfetch(base() + \"/api/enviar\")\n"
                "fetch('/cuenta/api/preferencias')\n"
                "<div data-slot=\"tarjeta\" />\nq('[data-slot=\"otro\"]')\n")
            reparto = {"apps": [{"id": "app/Go/Ui/web", "nombre": "App"}]}
            r = mapa.relaciones(raiz / "mapa", {"raiz": ".."}, reparto, {"app/Go/Ui/web/Inicio.tsx": []})
            self.assertEqual(r["archivos"]["app/Go/Ui/web/Inicio.tsx"]["api"],
                             ["/cuenta/api/preferencias", "enviar", "inicio"])
            self.assertEqual(r["slots"], {"tarjeta": "app/Go/Ui/web/Inicio.tsx"})
            self.assertEqual(r["apps"][0]["back"], "app/Go")
            self.assertIn("inicio", r["back"]["app/Go"])
            self.assertEqual(r["esquemas"], {"app/Go": ["app/Go/esquema.sql"]})

            motor = raiz / "mapa" / "motor"
            motor.mkdir(parents=True)
            (motor / "relaciones.js").write_text(
                "// Generado por mapa.py: no editar, se sobrescribe.\nwindow.MAPA_RELACIONES = %s;\n"
                % json.dumps(r, ensure_ascii=False),
                encoding="utf-8",
            )
            buf_resumen = io.StringIO()
            with contextlib.redirect_stdout(buf_resumen):
                self.assertEqual(mapa.indice(raiz / "mapa"), 0)
            resumen = buf_resumen.getvalue()
            self.assertIn("App: front=app/Go/Ui/web | back=app/Go", resumen)
            self.assertIn("app/Go/esquema.sql", resumen)

            buf_filtro = io.StringIO()
            with contextlib.redirect_stdout(buf_filtro):
                self.assertEqual(mapa.indice(raiz / "mapa", "preferencias"), 0)
            salida = buf_filtro.getvalue()
            self.assertIn("POST /cuenta/api/preferencias -> app/Go/Ui/rutas.go:30 (s.handlePreferencias)", salida)


if __name__ == "__main__":
    unittest.main()
