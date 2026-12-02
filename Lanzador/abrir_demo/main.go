package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

func main() {
	if err := abrirDemo(); err != nil {
		mostrarError("Map_editor", "No se pudo preparar la demo:\n\n"+err.Error())
		os.Exit(1)
	}
}

func abrirDemo() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	raiz := filepath.Dir(exe)
	mapaPy := filepath.Join(raiz, "Plantilla", "motor", "mapa.py")
	ejemplo := filepath.Join(raiz, "Ejemplo")
	if err := correrPython(raiz, mapaPy, "instalar", ejemplo); err != nil {
		return err
	}
	indice := filepath.Join(ejemplo, "Map_editor", "motor", "index.html")
	if _, err := os.Stat(indice); err != nil {
		return fmt.Errorf("falta %s", indice)
	}
	return abrirNavegador(indice)
}

func correrPython(dir string, args ...string) error {
	py := "python"
	if runtime.GOOS != "windows" {
		if _, err := exec.LookPath("python3"); err == nil {
			py = "python3"
		}
	}
	c := exec.Command(py, args...)
	c.Dir = dir
	ocultarVentana(c)
	out, err := c.CombinedOutput()
	if err != nil && len(out) > 0 {
		return fmt.Errorf("%w\n%s", err, string(out))
	}
	return err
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
