@echo off
rem Publica el servidor de seguridad de Senda en Cloudflare Workers (plan gratuito).
rem Se puede volver a ejecutar cuando cambie el servidor: los pasos ya hechos se saltan solos.
setlocal
cd /d "%~dp0server"
echo === 1/5 Dependencias del servidor ===
call npm install --no-audit --no-fund || goto :error
echo === 2/5 Cuenta de Cloudflare ===
call npx wrangler whoami | findstr /c:"You are logged in" >nul
if errorlevel 1 call npx wrangler login || goto :error
echo === 3/5 Base de datos D1 ===
findstr /c:"00000000-0000-0000-0000-000000000000" wrangler.jsonc >nul
if not errorlevel 1 (
  call npx wrangler d1 create senda
  call npx wrangler d1 list --json | node scripts/config.mjs d1 || goto :error
)
call npx wrangler d1 migrations apply senda --remote || goto :error
echo === 4/5 Publicando el Worker ===
call npx wrangler deploy || goto :error
echo.
echo === 5/5 Direccion para la app ===
echo Arriba aparece una linea parecida a  https://senda.TU-NOMBRE.workers.dev
set /p URL=Copiala y pegala aqui (clic derecho para pegar) y presiona Enter: 
node scripts/config.mjs url "%URL%" || goto :error
echo.
echo Listo. Para los correos de alerta ejecuta configurar-correo.bat (una vez).
echo Despues vuelve a compilar la app con recompilar-senda.bat.
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
