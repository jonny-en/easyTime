@echo off
setlocal

echo.
echo =============================
echo   easyTime -- Starting...
echo =============================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found. Please run install_win.bat first.
    pause
    exit /b 1
)

set PORT=3000
if not "%1"=="" set PORT=%1

:: Start the server in a new window so closing this launcher doesn't kill it
start "easyTime Server" /min cmd /c "node server.js"

:: Give the server a moment to bind
timeout /t 2 /nobreak >nul

:: Open the browser
start http://localhost:%PORT%

echo   easyTime is running at http://localhost:%PORT%
echo.
echo   The server is running in a minimised window called "easyTime Server".
echo   Close that window to stop the tracker.
echo.
pause
