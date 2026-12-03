@echo off
rem Actualiza todo sin preguntas: publica el servidor (Cloudflare) y manda a compilar el APK (EAS).
rem Sirve cuando la cuenta de Cloudflare, la base de datos y el proyecto de Expo ya existen.
setlocal
cd /d "%~dp0"
set EAS_NO_VCS=1
set EXPO_NO_TELEMETRY=1
echo === 1/3 Servidor: dependencias ===
pushd server
call npm install --no-audit --no-fund || goto :error
echo === 2/3 Servidor: tablas y publicacion ===
echo y| call npx wrangler d1 migrations apply senda --remote || goto :error
call npx wrangler deploy || goto :error
popd
echo === 3/3 App: dependencias y build del APK ===
call npm install --ignore-scripts --no-audit --no-fund || goto :error
call npx --yes eas-cli@latest build -p android --profile preview --no-wait --non-interactive 2>&1 | powershell -NoProfile -Command "$input | Tee-Object -FilePath senda-build.log"
echo.
echo LISTO-SENDA
pause
exit /b 0
:error
echo ERROR-SENDA: algo fallo, revisa el mensaje de arriba.
pause
exit /b 1
