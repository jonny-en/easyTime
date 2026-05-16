@echo off
setlocal enabledelayedexpansion

echo.
echo =============================
echo   easyTime -- Install
echo =============================
echo.

:: ── Check for Node.js >= 18 ──────────────────────────────────────────────────

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [!] Node.js not found. Downloading installer...
    goto :install_node
)

for /f "tokens=1 delims=." %%v in ('node -e "process.stdout.write(process.versions.node)"') do set NODE_MAJOR=%%v
if !NODE_MAJOR! lss 18 (
    echo [!] Node.js !NODE_MAJOR! found, but version 18 or newer is required. Downloading installer...
    goto :install_node
)

echo [OK] Node.js !NODE_MAJOR! detected.
goto :npm_install

:: ── Download and run Node.js LTS installer ───────────────────────────────────

:install_node
echo.
echo Downloading Node.js LTS installer...
set NODE_URL=https://nodejs.org/dist/v20.18.0/node-v20.18.0-x64.msi
set NODE_MSI=%TEMP%\node_installer.msi

powershell -Command "Invoke-WebRequest -Uri '%NODE_URL%' -OutFile '%NODE_MSI%'" 
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Download failed. Please install Node.js manually from https://nodejs.org
    pause
    exit /b 1
)

echo Installing Node.js (this may take a minute)...
msiexec /i "%NODE_MSI%" /quiet /norestart
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Installation failed. Please install Node.js manually from https://nodejs.org
    pause
    exit /b 1
)

:: Refresh PATH so node is available in this session
set "PATH=%PATH%;%ProgramFiles%\nodejs"
echo [OK] Node.js installed.

:: ── Install npm dependencies ──────────────────────────────────────────────────

:npm_install
echo.
echo Installing dependencies...
call npm install
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] npm install failed. Please check the error above.
    pause
    exit /b 1
)

echo.
echo [OK] Done.
echo.
echo =============================
echo   Run launch_win.bat to start easyTime
echo =============================
echo.
pause
