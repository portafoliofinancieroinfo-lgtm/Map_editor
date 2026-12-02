//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
)

func ocultarVentana(_ *exec.Cmd) {}

func mostrarError(_, texto string) {
	fmt.Fprintln(os.Stderr, texto)
}
