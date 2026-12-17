@echo off
rem Start the ShopPlanet server from the repository root (Windows).
cd /d "%~dp0\.."
echo Shopper map: http://localhost:3000   Staff dashboard: http://localhost:3000/admin.html
start "" http://localhost:3000
node server\server.js
pause
