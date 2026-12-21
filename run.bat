@echo off
setlocal
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js and npm are required. Install Node.js, then run this file again.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\electron.cmd" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 goto :failed
)

call npm start
if errorlevel 1 goto :failed
exit /b 0

:failed
echo.
echo Depot Desk could not start. Check the error above.
pause
exit /b 1
