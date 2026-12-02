@echo off
setlocal
python "%~dp0Plantilla\mapa.py" instalar "%~dp0Ejemplo"
if errorlevel 1 (
  echo.
  echo No se pudo preparar la demo. Verifica que Python este instalado.
  pause
  exit /b 1
)
python "%~dp0Ejemplo\maps\mapa.py" abrir
