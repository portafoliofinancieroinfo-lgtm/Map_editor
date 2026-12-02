package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

// Puerto fijo: el navegador guarda comentarios y grupos por origen; con puerto al azar se perdían.
const direccion = "127.0.0.1:47815"

var ultimoLatido atomic.Int64

type configMapa struct {
	Proyecto       string          `json:"proyecto"`
	Raiz           string          `json:"raiz"`
	UrlApp         string          `json:"url_app"`
	Encender       *configEncender `json:"encender"`
	SoloLectura    *bool           `json:"solo_lectura"` // sin la clave: sí
	LecturaPermite []string        `json:"lectura_permite"`
}

func main() {
	if err := abrir(); err != nil {
		mostrarError("Map_editor", "No se pudo abrir el mapa:\n\n"+err.Error())
		os.Exit(1)
	}
}

func abrir() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	mapaDir := filepath.Dir(exe)
	indice := filepath.Join(mapaDir, "motor", "index.html")
	if _, err := os.Stat(indice); err != nil {
		return fmt.Errorf("falta %s", indice)
	}
	cfg, err := leerConfig(mapaDir)
	if err != nil {
		return err
	}
	if err := actualizarDatos(mapaDir); err != nil { // el .exe no tiene consola: el aviso va en una ventana
		mostrarError("Map_editor", "No se pudieron actualizar todos los datos; el mapa abre con lo que hay.\n\n"+err.Error())
	}
	if strings.TrimSpace(cfg.UrlApp) == "" {
		return abrirNavegador(indice)
	}
	target, err := validarUrlApp(cfg.UrlApp)
	if err != nil {
		return err
	}
	raizProyecto := filepath.Clean(filepath.Join(mapaDir, cfg.Raiz))
	relMapa, err := filepath.Rel(raizProyecto, mapaDir)
	if err != nil || strings.HasPrefix(relMapa, "..") {
		return fmt.Errorf("raiz inválida en motor/mapa.json: %s", cfg.Raiz)
	}

	rutaMapa := fmt.Sprintf("/__mapa__/%s/motor/index.html", filepath.ToSlash(relMapa))
	ln, err := net.Listen("tcp", direccion)
	if err != nil {
		if mapaYaAbierto("http://"+direccion, cfg.Proyecto) {
			return abrirNavegador("http://" + direccion + rutaMapa)
		}
		fmt.Printf("Aviso: %s está ocupado; en esta sesión no verá los comentarios guardados antes.\n", direccion)
		if ln, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
			return err
		}
	}
	sig := make(chan os.Signal, 1)                    // antes de la demo: cerrar durante su arranque también debe apagarla
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM) // SIGTERM: cerrar la ventana de la consola
	if cfg.Encender != nil && !appEncendida(target) {
		fmt.Println("La aplicación está apagada: encendiéndola sin ventana...")
		apagar, err := encender(raizProyecto, cfg.Encender, target)
		if err != nil {
			fmt.Println("No se pudo:", err)
		}
		defer apagar()
	}
	srv := &http.Server{Handler: nuevoHandler(mapaDir, raizProyecto, cfg, target)}
	urlInicio := "http://" + ln.Addr().String() + rutaMapa

	fmt.Printf("Map_editor (%s) en %s\n", cfg.Proyecto, urlInicio)
	if appEncendida(target) {
		fmt.Printf("Conectado en vivo a %s\n", target.String())
	} else {
		fmt.Printf("%s está apagada: se muestran las pantallas recreadas.\n", target.String())
	}
	fmt.Println("Cierre esta ventana (o Ctrl+C) para apagar el mapa.")

	ultimoLatido.Store(time.Now().UnixNano())
	cerrar := make(chan struct{}, 1)
	go func() {
		for range time.Tick(10 * time.Second) {
			if time.Since(time.Unix(0, ultimoLatido.Load())) > 90*time.Second {
				select {
				case cerrar <- struct{}{}:
				default:
				}
				return
			}
		}
	}()

	go func() { _ = srv.Serve(ln) }()
	_ = abrirNavegador(urlInicio)

	select {
	case <-sig:
	case <-cerrar:
	}
	return srv.Close()
}

func appEncendida(target *url.URL) bool {
	host := target.Host
	if target.Port() == "" {
		host += ":80"
	}
	c, err := net.DialTimeout("tcp", host, 700*time.Millisecond)
	if err != nil {
		return false
	}
	_ = c.Close()
	return true
}

func mapaYaAbierto(base, proyecto string) bool {
	resp, err := (&http.Client{Timeout: 2 * time.Second}).Get(base + "/__mapa_meta__")
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	var meta map[string]string
	return json.NewDecoder(resp.Body).Decode(&meta) == nil && meta["proyecto"] == proyecto
}

func leerConfig(mapaDir string) (configMapa, error) {
	var cfg configMapa
	ruta := filepath.Join(mapaDir, "motor", "mapa.json")
	b, err := os.ReadFile(ruta)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return cfg, nil
		}
		return cfg, err
	}
	b = bytes.TrimPrefix(b, []byte("\xef\xbb\xbf"))
	if err := json.Unmarshal(b, &cfg); err != nil {
		return cfg, fmt.Errorf("motor/mapa.json inválido: %w", err)
	}
	return cfg, nil
}

func validarUrlApp(raw string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "http" {
		return nil, fmt.Errorf("url_app debe usar http://127.0.0.1 o http://localhost: %s", raw)
	}
	host := strings.ToLower(u.Hostname())
	if host != "127.0.0.1" && host != "localhost" {
		return nil, fmt.Errorf("url_app solo permite direcciones locales (127.0.0.1 o localhost): %s", raw)
	}
	if u.Path != "" && u.Path != "/" {
		return nil, fmt.Errorf("url_app no debe incluir subruta: %s", raw)
	}
	u.Path = ""
	u.RawQuery = ""
	u.Fragment = ""
	return u, nil
}

func esRutaBloqueada(rel string) bool {
	norm := strings.ReplaceAll(rel, "\\", "/")
	if strings.Contains(norm, "..") {
		return true
	}
	limpia := path.Clean("/" + norm)
	if limpia == "/" {
		return true
	}
	for _, seg := range strings.Split(strings.TrimPrefix(limpia, "/"), "/") {
		if seg == "" || seg == ".." || strings.HasPrefix(seg, ".") {
			return true
		}
		low := strings.ToLower(seg)
		if low == "datos_local" || low == "datos" || low == "node_modules" {
			return true
		}
	}
	ext := strings.ToLower(path.Ext(limpia))
	switch ext {
	case ".db", ".db-wal", ".db-shm", ".enc", ".exe", ".key":
		return true
	}
	return false
}

func nuevoHandler(mapaDir, raizProyecto string, cfg configMapa, target *url.URL) http.Handler {
	baseTarget := target.Scheme + "://" + target.Host
	proxy := httputil.NewSingleHostReverseProxy(target)
	origDirector := proxy.Director
	proxy.Director = func(req *http.Request) {
		proxyHost := req.Host
		origDirector(req)
		req.Host = target.Host
		for _, h := range []string{"Origin", "Referer"} {
			if v := req.Header.Get(h); v != "" && proxyHost != "" {
				v = strings.Replace(v, "http://"+proxyHost, baseTarget, 1)
				v = strings.Replace(v, "https://"+proxyHost, baseTarget, 1)
				req.Header.Set(h, v)
			}
		}
	}
	proxy.ModifyResponse = func(resp *http.Response) error {
		resp.Header.Del("X-Frame-Options")
		resp.Header.Del("Content-Security-Policy")
		if loc := resp.Header.Get("Location"); loc != "" && strings.HasPrefix(loc, baseTarget) {
			rel := strings.TrimPrefix(loc, baseTarget)
			if rel == "" {
				rel = "/"
			}
			resp.Header.Set("Location", rel)
		}
		return nil
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, err error) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		fmt.Fprintf(w, `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>App apagada</title>
<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:48px auto;padding:0 20px;line-height:1.5;color:#1b1d21}
code{background:#eef0f4;padding:2px 6px;border-radius:4px}button{padding:8px 14px;border-radius:8px;border:1px solid #2f5fd0;background:#2f5fd0;color:#fff;cursor:pointer;font:inherit}</style>
</head><body><h2>La aplicación no está encendida</h2>
<p>No se pudo conectar con <code>%s</code> (%v).</p>
<p>Abre primero tu aplicación y luego pulsa reintentar.</p>
<button type="button" onclick="location.reload()">Reintentar</button></body></html>`, baseTarget, err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/__mapa_latido__", func(w http.ResponseWriter, r *http.Request) {
		ultimoLatido.Store(time.Now().UnixNano())
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/__mapa_meta__", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		modo := "estatico"
		if appEncendida(target) {
			modo = "vivo"
		}
		_ = json.NewEncoder(w).Encode(map[string]string{
			"modo":     modo,
			"proyecto": cfg.Proyecto,
			"url_app":  baseTarget,
			"lectura":  strconv.FormatBool(soloLectura(cfg)),
			"mapa":     filepath.Base(mapaDir),
		})
	})
	mux.HandleFunc("/__mapa__/", func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/__mapa__/")
		rawRel := strings.TrimPrefix(r.URL.EscapedPath(), "/__mapa__/")
		if strings.Contains(rawRel, "..") || esRutaBloqueada(rel) {
			http.Error(w, "Prohibido", http.StatusForbidden)
			return
		}
		full := filepath.Join(raizProyecto, filepath.FromSlash(path.Clean("/"+rel)))
		comprobacion, err := filepath.Rel(raizProyecto, full)
		if err != nil || strings.HasPrefix(comprobacion, "..") {
			http.Error(w, "Prohibido", http.StatusForbidden)
			return
		}
		info, err := os.Stat(full)
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		f, err := os.Open(full)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		http.ServeContent(w, r, info.Name(), info.ModTime(), f)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if !permitida(cfg, r) {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Mapa en modo lectura: aquí no se guardan cambios."})
			return
		}
		proxy.ServeHTTP(w, r)
	})
	return soloLocal(mux)
}

func abrirNavegador(ruta string) error {
	switch runtime.GOOS {
	case "windows":
		cmd := exec.Command("cmd", "/c", "start", "", ruta)
		ocultarVentana(cmd)
		return cmd.Start()
	case "darwin":
		return exec.Command("open", ruta).Start()
	default:
		return exec.Command("xdg-open", ruta).Start()
	}
}
