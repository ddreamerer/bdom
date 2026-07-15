@echo off
cd /d "%~dp0"
echo Starting BACKROOMS ESCAPE...
start "" "http://127.0.0.1:8080/"
python -m http.server 8080 --bind 127.0.0.1
pause
