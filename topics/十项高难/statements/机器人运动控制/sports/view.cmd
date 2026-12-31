@echo off
setlocal
set "PY=H:\AI_OneShot_Model\.oneshot\tools\python-sports\Scripts\python.exe"
if not exist "%PY%" (
  echo Missing python-sports. See data\environment.md.
  pause
  exit /b 1
)
echo R robot  O overview  S start  F free  1-9 0 - = cameras  Esc close
"%PY%" -B -X utf8 "%~dp0tools\replay.py" %*
if errorlevel 1 pause
