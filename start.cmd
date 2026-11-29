@echo off
REM CampusFest Sponsor Growth Center - one-click start (Windows). Needs Node.js 20+ from https://nodejs.org
setlocal
cd /d "%~dp0app"
where node >nul 2>nul || (echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODEMAJOR=%%v
if %NODEMAJOR% LSS 20 (echo Node.js 20 or newer is required. You have: & node -v & pause & exit /b 1)
if not exist node_modules (echo Installing packages, first run only... & call npm ci --no-audit --no-fund || (pause & exit /b 1))
if not exist .next\BUILD_ID (echo Building the app, first run only... & call npm run build || (pause & exit /b 1))
echo.
echo Starting on http://localhost:3000  (close this window to stop)
start "" http://localhost:3000
call npm start
