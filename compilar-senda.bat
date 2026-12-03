@echo off
rem Compila el APK de Senda en EAS (cuenta azkyel), igual que FinCL.
rem La primera vez crea el proyecto @azkyel/senda y la llave de firma (responde "Y").
setlocal
cd /d "%~dp0"
set EAS_NO_VCS=1
set EXPO_NO_TELEMETRY=1
echo === Instalando dependencias ===
call npm install --ignore-scripts --no-audit --no-fund || goto :error
findstr /c:"projectId" app.json >nul
if errorlevel 1 (
  echo === Creando el proyecto @azkyel/senda en Expo ===
  call npx --yes eas-cli@latest init --force || goto :error
)
echo === Enviando el build a EAS (perfil preview, APK) ===
call npx --yes eas-cli@latest build -p android --profile preview --no-wait 2>&1 | powershell -NoProfile -Command "$input | Tee-Object -FilePath senda-build.log"
findstr /c:"expo.dev" senda-build.log
echo.
echo Listo. El link del build quedo en senda-build.log (la cola gratuita puede tardar ~30 min).
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
