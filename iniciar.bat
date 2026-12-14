@echo off
cd /d "%~dp0"
echo Instalando/conferindo as bibliotecas (so demora na primeira vez)...
python -m pip install -q -r requirements.txt
echo.
start "" http://localhost:5000
python app.py
pause
