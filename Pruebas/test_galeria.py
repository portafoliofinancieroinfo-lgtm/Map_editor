import contextlib
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Plantilla" / "motor"))
import mapa  # noqa: E402


class Galerias(unittest.TestCase):
    def test_solo_arma_cuando_cambian_las_fuentes(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp).resolve()
            for r in ("app/node_modules", "front", "Map_editor/motor", "Map_editor/galeria"):
                (raiz / r).mkdir(parents=True)
            fuente, salida = raiz / "front" / "boton.tsx", raiz / "Map_editor" / "galeria" / "g.html"
            fuente.write_text("x")
            salida.write_text("x")
            config = {"raiz": "..", "galeria": {"fuentes": ["front"], "apps": {"app": "../galeria/g.html"}}}
            for edad_salida, veces in ((2000, 0), (500, 1)):
                os.utime(fuente, (1000, 1000))
                os.utime(salida, (edad_salida, edad_salida))
                with mock.patch.object(mapa.shutil, "which", return_value="npm"), \
                        mock.patch.object(mapa.subprocess, "run") as correr, contextlib.redirect_stdout(io.StringIO()):
                    correr.return_value.returncode = 0
                    mapa.armar_galerias(raiz / "Map_editor", config)
                self.assertEqual(correr.call_count, veces)


if __name__ == "__main__":
    unittest.main()
