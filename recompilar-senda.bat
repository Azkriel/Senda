@echo off
rem Igual que compilar-senda.bat, para cuando el proyecto y la llave ya existen.
setlocal
cd /d "%~dp0"
set EAS_NO_VCS=1
set EXPO_NO_TELEMETRY=1
call npm install --ignore-scripts --no-audit --no-fund || goto :error
call npx --yes eas-cli@latest build -p android --profile preview --no-wait --non-interactive 2>&1 | powershell -NoProfile -Command "$input | Tee-Object -FilePath senda-build.log"
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
