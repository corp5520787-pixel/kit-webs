:; # kit.cmd: la puerta a las herramientas del kit. La MISMA orden en Mac, Linux y Windows: ./kit.cmd herramienta argumentos
:; # En Mac y Linux, esta línea le pasa el control al script "kit" (las líneas que empiezan con ":;" solo las lee sh).
:; exec /bin/sh "$(dirname "$0")/kit" "$@"
@echo off
rem En Windows: el kit trae su propio Node. La primera vez lo baja de nodejs.org con su huella revisada (herramientas\lib\trae_node.ps1).
rem Sin etiquetas ni GOTO a proposito: este archivo usa saltos de linea de Mac (los necesita la parte de arriba).
setlocal
set "KIT_DIR=%~dp0"
set "NODE_EXE=%KIT_DIR%.node\v24.22.1\node.exe"
if not exist "%NODE_EXE%" (
  if /i "%~1"=="candado" (
    echo Candado del kit: el kit todavia no esta preparado, asi que no se puede revisar esta accion y NO se hizo. 1>&2
    echo Pidele al asistente: Empecemos ^(prepara el kit en un minuto^) y vuelve a intentar. 1>&2
    exit /b 2
  )
  powershell -NoProfile -ExecutionPolicy Bypass -File "%KIT_DIR%herramientas\lib\trae_node.ps1" -Kit "%KIT_DIR%." -Version 24.22.1
  if errorlevel 1 exit /b 1
)
"%NODE_EXE%" "%KIT_DIR%herramientas\lib\kit.mjs" %*
exit /b %ERRORLEVEL%
