package main

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"time"
)

// configEncender: cómo arrancar la app, sin ventana, cuando url_app está apagada.
type configEncender struct {
	Env      map[string]string `json:"env"`
	Procesos [][]string        `json:"procesos"` // [ejecutable relativo al proyecto, argumentos...]
}

func soloLectura(cfg configMapa) bool { return cfg.SoloLectura == nil || *cfg.SoloLectura }

// permitida: en modo lectura (de fábrica) solo pasan las consultas y los POST de lectura_permite (p. ej. entrar).
func permitida(cfg configMapa, r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return true
	}
	return !soloLectura(cfg) || (r.Method == http.MethodPost && slices.Contains(cfg.LecturaPermite, r.URL.Path))
}

// soloLocal impide que una página ajena llegue a la app apuntando su dominio a 127.0.0.1.
func soloLocal(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if host, _, err := net.SplitHostPort(r.Host); err != nil || (host != "127.0.0.1" && host != "localhost") {
			http.Error(w, "Prohibido", http.StatusForbidden)
			return
		}
		h.ServeHTTP(w, r)
	})
}

// comandos arma los procesos sin arrancarlos; rechaza ejecutables fuera del proyecto.
func comandos(raiz string, e *configEncender) ([]*exec.Cmd, error) {
	env := os.Environ()
	for k, v := range e.Env {
		env = append(env, k+"="+v)
	}
	var cmds []*exec.Cmd
	for _, p := range e.Procesos {
		if len(p) == 0 || !filepath.IsLocal(filepath.FromSlash(p[0])) {
			return nil, fmt.Errorf("encender.procesos: el ejecutable debe estar dentro del proyecto: %v", p)
		}
		exe := filepath.Join(raiz, filepath.FromSlash(p[0]))
		if _, err := os.Stat(exe); err != nil {
			return nil, fmt.Errorf("falta %s: compile primero la aplicación", exe)
		}
		c := exec.Command(exe, p[1:]...)
		c.Dir, c.Env = filepath.Dir(exe), env
		ocultarVentana(c)
		cmds = append(cmds, c)
	}
	if len(cmds) == 0 {
		return nil, errors.New("encender.procesos está vacío")
	}
	return cmds, nil
}

func matar(c *exec.Cmd) {
	if runtime.GOOS == "windows" { // /T: también los procesos que la app abrió
		tk := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(c.Process.Pid))
		ocultarVentana(tk)
		_ = tk.Run()
	}
	_ = c.Process.Kill()
}

// encender arranca la app y espera a que responda; devuelve cómo apagarla.
func encender(raiz string, e *configEncender, target *url.URL) (func(), error) {
	nada := func() {}
	cmds, err := comandos(raiz, e)
	if err != nil {
		return nada, err
	}
	var vivos []*exec.Cmd
	apagar := func() {
		for _, c := range vivos {
			matar(c)
		}
	}
	termino := make(chan error, len(cmds))
	for _, c := range cmds {
		if err := c.Start(); err != nil {
			apagar()
			return nada, err
		}
		vivos = append(vivos, c)
		go func() { termino <- c.Wait() }()
	}
	for limite := time.Now().Add(30 * time.Second); time.Now().Before(limite); {
		select {
		case err := <-termino:
			apagar()
			return nada, fmt.Errorf("la aplicación se cerró al arrancar: %v", err)
		case <-time.After(300 * time.Millisecond):
		}
		if appEncendida(target) {
			return apagar, nil
		}
	}
	apagar()
	return nada, fmt.Errorf("la aplicación no respondió en %s", target)
}
