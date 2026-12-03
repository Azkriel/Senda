@echo off
rem Pide al servidor de Senda un correo de prueba y guarda la respuesta en prueba-correo.txt.
rem Uso: probar-correo.bat correo@ejemplo.cl
setlocal
cd /d "%~dp0"
set MAIL=%~1
if "%MAIL%"=="" set /p MAIL=Correo de destino: 
curl -s -X POST https://senda.senda1.workers.dev/api/trip -H "Content-Type: application/json" -d "{\"action\":\"test\",\"email\":\"%MAIL%\",\"name\":\"prueba\"}" > prueba-correo.txt
type prueba-correo.txt
echo.
timeout /t 3 >nul
