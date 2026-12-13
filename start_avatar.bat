@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "ROOT_DIR=%~dp0"
set "WEB_DIR=%ROOT_DIR%web"
set "DESKTOP_DIR=%ROOT_DIR%desktop"
set "ELECTRON_EXE=%DESKTOP_DIR%\node_modules\electron\dist\electron.exe"

if /I "%~1"=="web" goto :launch_web

if not exist "%WEB_DIR%\node_modules" (
  echo [Charter-Live2D] Installing web dependencies...
  pushd "%WEB_DIR%"
  call npm install
  popd
)

if not exist "%WEB_DIR%\dist\index.html" (
  echo [Charter-Live2D] Building web stage bundle...
  pushd "%WEB_DIR%"
  call npm run build
  popd
)

if not exist "%ELECTRON_EXE%" (
  echo [Charter-Live2D] Installing desktop widget shell...
  pushd "%DESKTOP_DIR%"
  call npm install
  node -e "require('./node_modules/electron')" >nul
  popd
)

if not exist "%ELECTRON_EXE%" (
  echo [Charter-Live2D] Electron binary not found after install.
  pause
  exit /b 1
)

echo [Charter-Live2D] Launching transparent desktop widget...
start "" "%ELECTRON_EXE%" "%DESKTOP_DIR%"
endlocal
exit /b 0

:launch_web
set "PORT=5173"
set "URL=http://localhost:%PORT%/"
curl.exe -fsS --max-time 1 "%URL%" >nul 2>&1
if not errorlevel 1 goto :open_web_browser

start "Charter-Live2D Server" /D "%WEB_DIR%" /min cmd /k "npm run dev -- --port %PORT%"
set /a TRIES=0
:wait_web
curl.exe -fsS --max-time 1 "%URL%" >nul 2>&1
if not errorlevel 1 goto :open_web_browser
set /a TRIES+=1
if %TRIES% GEQ 30 exit /b 1
ping -n 2 127.0.0.1 >nul
goto :wait_web

:open_web_browser
start "" "%URL%"
endlocal
exit /b 0
