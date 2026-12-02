import shutil
import subprocess
import unittest
from pathlib import Path

LIENZO = Path(__file__).resolve().parent.parent / "Plantilla" / "motor" / "lienzo.js"
NODE = shutil.which("node")

COMPROBAR = """
const assert = require('assert');
const negro = [0, 0, 0, 1], blanco = [255, 255, 255, 1];
assert.ok(Math.abs(contraste(negro, blanco) - 21) < 1e-9);
assert.strictEqual(contraste(blanco, blanco), 1);
assert.ok(Math.abs(contraste([119, 119, 119, 1], blanco) - 4.478) < 0.001);
assert.strictEqual(contraste([0, 0, 0, 0], blanco), 1);
assert.deepStrictEqual(fondoCompuesto([]), blanco);
assert.deepStrictEqual(fondoCompuesto([[0, 0, 0, 0.5]]), [127.5, 127.5, 127.5, 1]);
assert.deepStrictEqual(fondoCompuesto([[0, 0, 0, 0], negro]), negro);
assert.deepStrictEqual([minimoAA(24, 400), minimoAA(18.66, 700), minimoAA(18.66, 400), minimoAA(16, 700)], [3, 3, 4.5, 4.5]);
"""


class PruebaContraste(unittest.TestCase):
    @unittest.skipUnless(NODE, "sin node en PATH")
    def test_contraste(self):
        texto = LIENZO.read_text(encoding="utf-8")
        puras = texto[texto.index("const mezclar ="):texto.index("/* ---------- fin contraste")]
        r = subprocess.run([NODE, "-e", puras + COMPROBAR], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.assertEqual(r.returncode, 0, r.stdout.decode("utf-8", "replace"))


if __name__ == "__main__":
    unittest.main()
