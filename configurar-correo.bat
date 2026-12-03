@echo off
rem Guarda en Cloudflare la clave de Resend (correos de alerta). Gratis: 3.000 correos al mes.
setlocal
cd /d "%~dp0server"
echo Crea una cuenta en https://resend.com y genera una API key (empieza con re_).
echo Al pedirlo, pegala con clic derecho y presiona Enter.
call npx wrangler secret put RESEND_API_KEY || goto :error
echo.
echo Si verificaste un dominio en Resend, escribe la direccion que enviara las alertas
echo (ej: alertas@tudominio.cl). Si no tienes dominio, deja vacio y presiona Enter.
set /p MAIL=Correo remitente: 
if not "%MAIL%"=="" (
  node -e "process.stdout.write('Senda <'+process.argv[1]+'>')" "%MAIL%" | npx wrangler secret put ALERT_FROM || goto :error
)
echo Listo.
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
