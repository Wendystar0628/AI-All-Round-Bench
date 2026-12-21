@echo off
rem Nested OS launcher (same as npm start). Arguments are passed through:
rem   --data-dir <dir> --width <w> --height <h> --remote-debugging-port=<port>
cd /d "%~dp0"
if not exist "node_modules\electron" call npm install
call npm start -- %*
