package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestSoloLecturaDeFabrica(t *testing.T) {
	cfg := configMapa{LecturaPermite: []string{"/cuenta/api/entrar"}}
	casos := map[[2]string]bool{
		{"GET", "/api/terceros"}: true, {"POST", "/cuenta/api/entrar"}: true,
		{"POST", "/api/guardar"}: false, {"DELETE", "/cuenta/api/entrar"}: false,
		{"POST", "/cuenta/api/entrar/"}: false, {"PUT", "/siigo/api/x"}: false,
	}
	for c, quiero := range casos {
		if permitida(cfg, httptest.NewRequest(c[0], c[1], nil)) != quiero {
			t.Errorf("%v: quería %v", c, quiero)
		}
	}
	no := false
	cfg.SoloLectura = &no
	if !permitida(cfg, httptest.NewRequest("POST", "/api/guardar", nil)) {
		t.Error("solo_lectura=false debe dejar guardar")
	}
}

func TestSoloLocal(t *testing.T) {
	h := soloLocal(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	for host, quiero := range map[string]int{"127.0.0.1:47815": 200, "localhost:47815": 200, "ajeno.test:47815": 403} {
		r, w := httptest.NewRequest("GET", "/", nil), httptest.NewRecorder()
		r.Host = host
		h.ServeHTTP(w, r)
		if w.Code != quiero {
			t.Errorf("%s: %d", host, w.Code)
		}
	}
}

func TestComandos(t *testing.T) {
	raiz := t.TempDir()
	if err := os.WriteFile(filepath.Join(raiz, "app.exe"), nil, 0o700); err != nil {
		t.Fatal(err)
	}
	if _, err := comandos(raiz, &configEncender{Procesos: [][]string{{"app.exe"}}}); err != nil {
		t.Fatal(err)
	}
	for _, malo := range []string{"../app.exe", filepath.Join(raiz, "app.exe"), "no-existe.exe"} {
		if _, err := comandos(raiz, &configEncender{Procesos: [][]string{{malo}}}); err == nil {
			t.Errorf("aceptó %s", malo)
		}
	}
}
