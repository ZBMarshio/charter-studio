@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "ROOT_DIR=%~dp0"
set "ROOT_DIR_CLEAN=%ROOT_DIR:~0,-1%"
set "WEB_DIR=%ROOT_DIR%web"
set "DESKTOP_DIR=%ROOT_DIR%desktop"
set "ELECTRON_EXE=%DESKTOP_DIR%\node_modules\electron\dist\electron.exe"
set "SHORTCUT_SCRIPT=%ROOT_DIR%tools\create_shortcut.ps1"
set "ROOT_SHORTCUT=%ROOT_DIR%Charter Studio.lnk"
set "DID_INSTALL=0"

if /I "%~1"=="web" goto :launch_web
if /I "%~1"=="shortcut" goto :create_shortcuts_only

if not exist "%WEB_DIR%\node_modules" (
  set "DID_INSTALL=1"
  echo [Charter Studio] Installing web dependencies...
  pushd "%WEB_DIR%"
  call npm install
  if errorlevel 1 (
    popd
    echo [Charter Studio] Failed to install web dependencies.
    pause
    exit /b 1
  )
  popd
)

if not exist "%WEB_DIR%\dist\index.html" (
  echo [Charter Studio] Building web stage bundle...
  pushd "%WEB_DIR%"
  call npm run build
  if errorlevel 1 (
    popd
    echo [Charter Studio] Failed to build web stage bundle.
    pause
    exit /b 1
  )
  popd
)

if not exist "%ELECTRON_EXE%" (
  set "DID_INSTALL=1"
  echo [Charter Studio] Installing desktop widget shell...
  pushd "%DESKTOP_DIR%"
  call npm install
  if errorlevel 1 (
    popd
    echo [Charter Studio] Failed to install desktop widget shell.
    pause
    exit /b 1
  )
  node -e "require('./node_modules/electron')" >nul
  popd
)

if not exist "%ELECTRON_EXE%" (
  echo [Charter Studio] Electron binary not found after install.
  pause
  exit /b 1
)

if "%DID_INSTALL%"=="1" (
  call :ensure_shortcuts
) else if not exist "%ROOT_SHORTCUT%" (
  call :ensure_shortcuts
)

echo [Charter Studio] Launching transparent desktop widget...
start "" "%ELECTRON_EXE%" "%DESKTOP_DIR%"
endlocal
exit /b 0

:create_shortcuts_only
if not exist "%ELECTRON_EXE%" (
  echo [Charter Studio] Electron is not installed yet. Please run start_avatar.bat first.
  pause
  exit /b 1
)
call :ensure_shortcuts
endlocal
exit /b 0

:ensure_shortcuts
if exist "%SHORTCUT_SCRIPT%" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SHORTCUT_SCRIPT%" -RootDir "%ROOT_DIR_CLEAN%" -Desktop
)
exit /b 0

:launch_web
set "PORT=5173"
set "URL=http://localhost:%PORT%/"
curl.exe -fsS --max-time 1 "%URL%" >nul 2>&1
if not errorlevel 1 goto :open_web_browser

start "Charter Studio Server" /D "%WEB_DIR%" /min cmd /k "npm run dev -- --port %PORT%"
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
