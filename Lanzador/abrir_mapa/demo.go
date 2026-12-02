package main

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// configDemo: cómo encender la app, oculta y con datos de prueba, cuando url_app está apagada.
// En env y args, {datos} es la carpeta de prueba y {llave} un secreto propio de esa carpeta.
type configDemo struct {
	Url      string            `json:"url"`
	Env      map[string]string `json:"env"`
	Procesos [][]string        `json:"procesos"` // [ejecutable relativo al proyecto, argumentos...]
}

func carpetaDemo(proyecto string) (string, error) {
	base, err := os.UserCacheDir() // fuera del repositorio y lejos de los datos reales
	if err != nil {
		return "", err
	}
	if proyecto == "" || !filepath.IsLocal(proyecto) {
		return "", fmt.Errorf("nombre de proyecto no válido: %q", proyecto)
	}
	return filepath.Join(base, "Map_editor", proyecto, "demo"), nil
}

func llaveDemo(ruta string) (string, error) {
	b, err := os.ReadFile(ruta)
	if err == nil && strings.TrimSpace(string(b)) != "" {
		return strings.TrimSpace(string(b)), nil
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	r := make([]byte, 32)
	if _, err := rand.Read(r); err != nil {
		return "", err
	}
	llave := hex.EncodeToString(r)
	return llave, os.WriteFile(ruta, []byte(llave), 0o600)
}

// entornoSin quita las variables heredadas de las mismas familias que configura la demo (p. ej. SIIGO_*):
// unas credenciales reales en Windows no deben llegar a la copia de prueba.
func entornoSin(heredado []string, demo map[string]string) []string {
	var familias []string
	for k := range demo {
		if f, _, hay := strings.Cut(k, "_"); hay {
			familias = append(familias, strings.ToUpper(f)+"_")
		}
	}
	return slices.DeleteFunc(heredado, func(v string) bool {
		return slices.ContainsFunc(familias, func(f string) bool { return strings.HasPrefix(strings.ToUpper(v), f) })
	})
}

// comandosDemo arma los procesos sin arrancarlos; rechaza ejecutables fuera del proyecto.
func comandosDemo(raiz string, d *configDemo, datos, llave string) ([]*exec.Cmd, error) {
	r := strings.NewReplacer("{datos}", datos, "{llave}", llave)
	env := entornoSin(os.Environ(), d.Env)
	for k, v := range d.Env {
		env = append(env, k+"="+r.Replace(v)) // la última definición manda
	}
	var cmds []*exec.Cmd
	for _, p := range d.Procesos {
		if len(p) == 0 || !filepath.IsLocal(filepath.FromSlash(p[0])) {
			return nil, fmt.Errorf("demo.procesos: el ejecutable debe estar dentro del proyecto: %v", p)
		}
		exe := filepath.Join(raiz, filepath.FromSlash(p[0]))
		if _, err := os.Stat(exe); err != nil {
			return nil, fmt.Errorf("falta %s: compile primero la aplicación", exe)
		}
		var args []string
		for _, a := range p[1:] {
			args = append(args, r.Replace(a))
		}
		c := exec.Command(exe, args...)
		c.Dir, c.Env, c.Stdout, c.Stderr = filepath.Dir(exe), env, os.Stdout, os.Stderr
		cmds = append(cmds, c)
	}
	if len(cmds) == 0 {
		return nil, errors.New("demo.procesos está vacío")
	}
	return cmds, nil
}

// encenderDemo devuelve la dirección de la app de prueba y cómo apagarla.
func encenderDemo(raiz, proyecto string, d *configDemo) (*url.URL, func(), error) {
	nada := func() {}
	target, err := validarUrlApp(d.Url)
	if err != nil {
		return nil, nada, err
	}
	if appEncendida(target) { // no se sabe qué hay ahí: podría tener datos reales
		return nil, nada, fmt.Errorf("el puerto de %s ya está ocupado", target)
	}
	datos, err := carpetaDemo(proyecto)
	if err != nil {
		return nil, nada, err
	}
	if err := os.MkdirAll(filepath.Join(datos, "usuarios"), 0o700); err != nil {
		return nil, nada, err
	}
	llave, err := llaveDemo(filepath.Join(datos, ".llave"))
	if err != nil {
		return nil, nada, err
	}
	cmds, err := comandosDemo(raiz, d, datos, llave)
	if err != nil {
		return nil, nada, err
	}
	var vivos []*exec.Cmd
	apagar := func() {
		for _, c := range vivos {
			_ = c.Process.Kill()
		}
	}
	termino := make(chan error, len(cmds))
	for _, c := range cmds {
		if err := c.Start(); err != nil {
			apagar()
			return nil, nada, err
		}
		vivos = append(vivos, c)
		go func() { termino <- c.Wait() }()
	}
	for limite := time.Now().Add(30 * time.Second); time.Now().Before(limite); {
		select {
		case err := <-termino:
			apagar()
			return nil, nada, fmt.Errorf("la aplicación de prueba se cerró al arrancar: %v", err)
		case <-time.After(300 * time.Millisecond):
		}
		if appEncendida(target) {
			fmt.Printf("Datos de prueba en %s\n", datos)
			return target, apagar, nil
		}
	}
	apagar()
	return nil, nada, fmt.Errorf("la aplicación de prueba no respondió en %s", target)
}
