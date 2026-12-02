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
		fmt.Fprintln(os.Stderr, "\nNo se pudo preparar la demo:", err)
		fmt.Println("Presione Enter para cerrar.")
		fmt.Scanln()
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
	c.Dir, c.Stdout, c.Stderr = dir, os.Stdout, os.Stderr
	return c.Run()
}

func abrirNavegador(ruta string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("cmd", "/c", "start", "", ruta).Start()
	case "darwin":
		return exec.Command("open", ruta).Start()
	default:
		return exec.Command("xdg-open", ruta).Start()
	}
}
