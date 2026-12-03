@echo off
rem Igual que compilar-senda.bat, para cuando el proyecto y la llave ya existen.
setlocal
cd /d "%~dp0"
set EAS_NO_VCS=1
set EAS_PROJECT_ROOT=%~dp0
set EXPO_NO_TELEMETRY=1
call npm install --ignore-scripts --no-audit --no-fund || goto :error
call npx --yes eas-cli@latest build -p android --profile preview --no-wait --non-interactive > senda-build.log 2>&1
type senda-build.log
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
