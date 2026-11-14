@echo off
echo ========================================
echo AlienTestTools - Quick Test Script
echo ========================================
echo.

echo [1/3] Checking Node.js...
node --version
if errorlevel 1 (
    echo ERROR: Node.js not found!
    pause
    exit /b 1
)

echo.
echo [2/3] Checking if electron is installed...
if not exist "node_modules\electron" (
    echo Electron not found, installing...
    npm install
)

echo.
echo [3/3] Starting application...
echo.
echo ** Check the console output for: **
echo    - [preload] alienAPI exposed successfully!
echo    - [app.js] window.alienAPI: [object Object]
echo.
echo ** Also check preload-debug.log after running **
echo.
pause

npm start
