package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// actualizarDatos pone el mapa al día antes de mostrarlo ("mapa.py actualizar": detecta cambios y rearma lo que
// haga falta). Si no hay Python o falla, se avisa y el mapa abre con los datos que ya tenía.
func actualizarDatos(mapaDir string) error {
	script := filepath.Join(mapaDir, "motor", "mapa.py")
	if _, err := os.Stat(script); err != nil {
		return nil
	}
	python, err := exec.LookPath("python")
	if err != nil {
		if python, err = exec.LookPath("python3"); err != nil {
			return err
		}
	}
	ctx, cancelar := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancelar()
	c := exec.CommandContext(ctx, python, script, "actualizar")
	c.Dir = mapaDir
	ocultarVentana(c)
	c.Env = append(os.Environ(), "PYTHONDONTWRITEBYTECODE=1", "PYTHONIOENCODING=utf-8")
	c.WaitDelay = 5 * time.Second
	if salida, err := c.CombinedOutput(); err != nil {
		return fmt.Errorf("%w\n%s", err, salida[max(0, len(salida)-1500):])
	}
	return nil
}
