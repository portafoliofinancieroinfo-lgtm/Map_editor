package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

func main() {
	if err := abrir(); err != nil {
		fmt.Fprintln(os.Stderr, "No se pudo abrir el mapa:", err)
		fmt.Println("Presione Enter para cerrar.")
		fmt.Scanln()
		os.Exit(1)
	}
}

func abrir() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	indice := filepath.Join(filepath.Dir(exe), "motor", "index.html")
	if _, err := os.Stat(indice); err != nil {
		return fmt.Errorf("falta %s", indice)
	}
	return abrirNavegador(indice)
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
