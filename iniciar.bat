@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python no esta instalado. Instala Python 3 y vuelve a intentar.
  pause
  exit /b 1
)
python server.py
pause
