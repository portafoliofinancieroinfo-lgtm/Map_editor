package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestValidarUrlApp(t *testing.T) {
	if _, err := validarUrlApp("http://127.0.0.1:8080"); err != nil {
		t.Fatalf("debería aceptar 127.0.0.1: %v", err)
	}
	if _, err := validarUrlApp("http://localhost:3000/"); err != nil {
		t.Fatalf("debería aceptar localhost: %v", err)
	}
	for _, mala := range []string{"https://ejemplo.com", "http://192.168.1.2:8080", "http://127.0.0.1:8080/sub"} {
		if _, err := validarUrlApp(mala); err == nil {
			t.Fatalf("debería rechazar %s", mala)
		}
	}
}

func TestProxyYManejoEstatico(t *testing.T) {
	raiz := t.TempDir()
	mapaDir := filepath.Join(raiz, "Map_editor")
	if err := os.MkdirAll(filepath.Join(mapaDir, "motor"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(mapaDir, "motor", "index.html"), []byte("<h1>Mapa</h1>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(raiz, ".env"), []byte("SECRETO=1"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(raiz, "Datos_local"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(raiz, "Datos_local", "cuentas.db"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	var targetURL string
	destino := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redir" {
			w.Header().Set("Location", targetURL+"/destino")
			w.Header().Set("X-Frame-Options", "DENY")
			w.WriteHeader(http.StatusFound)
			return
		}
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'none'")
		_, _ = w.Write([]byte("OK host=" + r.Host + " origin=" + r.Header.Get("Origin")))
	}))
	defer destino.Close()
	targetURL = destino.URL

	u, err := url.Parse(destino.URL)
	if err != nil {
		t.Fatal(err)
	}
	h := nuevoHandler(mapaDir, raiz, configMapa{Proyecto: "Demo", Raiz: "..", UrlApp: destino.URL}, u)
	srv := httptest.NewServer(h)
	defer srv.Close()

	// 1. Metadata
	res, err := http.Get(srv.URL + "/__mapa_meta__")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("meta falló: %v %v", res, err)
	}
	var meta map[string]string
	if err := json.NewDecoder(res.Body).Decode(&meta); err != nil || meta["modo"] != "vivo" {
		t.Fatalf("meta inválido: %v %v", meta, err)
	}
	res.Body.Close()

	// 2. Archivos del mapa permitidos y sensibles bloqueados
	res, err = http.Get(srv.URL + "/__mapa__/Map_editor/motor/index.html")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("index.html falló: %v", err)
	}
	res.Body.Close()

	if !esRutaBloqueada("../fuera") || !esRutaBloqueada("a/../.env") {
		t.Fatal("esRutaBloqueada no detectó traversal o archivo oculto")
	}
	for _, prohibido := range []string{"/__mapa__/.env", "/__mapa__/Datos_local/cuentas.db", "/__mapa__/..%2ffuera"} {
		r, err := http.Get(srv.URL + prohibido)
		if err != nil || (r.StatusCode != 403 && r.StatusCode != 400 && r.StatusCode != 404) {
			t.Fatalf("ruta sensible %s no bloqueada: %v %v", prohibido, r, err)
		}
		r.Body.Close()
	}

	// 3. Proxy quita X-Frame-Options / CSP y reescribe Origin + Location
	req, _ := http.NewRequest("GET", srv.URL+"/hola", nil)
	req.Header.Set("Origin", srv.URL)
	res, err = http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("proxy /hola falló: %v", err)
	}
	if res.Header.Get("X-Frame-Options") != "" || res.Header.Get("Content-Security-Policy") != "" {
		t.Fatal("no eliminó X-Frame-Options o Content-Security-Policy")
	}
	res.Body.Close()

	cliNoRedir := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err = cliNoRedir.Get(srv.URL + "/redir")
	if err != nil || res.Header.Get("Location") != "/destino" {
		t.Fatalf("Location no reescrito: %v %q", err, res.Header.Get("Location"))
	}
	res.Body.Close()
}

func TestActualizarDatos(t *testing.T) {
	if _, err := exec.LookPath("python"); err != nil {
		t.Skip("sin Python")
	}
	mapaDir := t.TempDir()
	if err := actualizarDatos(mapaDir); err != nil {
		t.Fatalf("sin mapa.py no hay nada que hacer: %v", err)
	}
	if err := os.MkdirAll(filepath.Join(mapaDir, "motor"), 0o755); err != nil {
		t.Fatal(err)
	}
	script := "import sys\nopen('hecho', 'w').write(sys.argv[1])\n"
	if err := os.WriteFile(filepath.Join(mapaDir, "motor", "mapa.py"), []byte(script), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := actualizarDatos(mapaDir); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile(filepath.Join(mapaDir, "hecho")); err != nil || string(b) != "actualizar" {
		t.Fatalf("no ejecutó actualizar: %q %v", b, err)
	}
}
