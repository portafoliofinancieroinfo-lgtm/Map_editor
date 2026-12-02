package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestComandosDemo(t *testing.T) {
	raiz := t.TempDir()
	if err := os.WriteFile(filepath.Join(raiz, "app.exe"), nil, 0o700); err != nil {
		t.Fatal(err)
	}
	if e := entornoSin([]string{"SIIGO_ACCESS_KEY=x", "Path=y"}, map[string]string{"SIIGO_DATOS": ""}); len(e) != 1 || e[0] != "Path=y" {
		t.Fatalf("heredó credenciales: %v", e)
	}
	d := &configDemo{Env: map[string]string{"DATOS": "{datos}"}, Procesos: [][]string{{"app.exe", "-k", "{llave}"}}}
	c, err := comandosDemo(raiz, d, "carpeta", "secreto")
	if err != nil || c[0].Args[2] != "secreto" || c[0].Env[len(c[0].Env)-1] != "DATOS=carpeta" {
		t.Fatalf("no sustituyó: %v %v", c, err)
	}
	for _, malo := range []string{"../app.exe", filepath.Join(raiz, "app.exe"), "no-existe.exe"} {
		d.Procesos = [][]string{{malo}}
		if _, err := comandosDemo(raiz, d, "", ""); err == nil {
			t.Errorf("aceptó %s", malo)
		}
	}
}
