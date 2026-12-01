@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Paquet Microsoft Store
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js n'est pas installe.
  pause
  exit /b 1
)
echo [npm install] Verification des dependances...
call npm install --no-audit --no-fund
if errorlevel 1 goto erreur
if exist dist-electron rmdir /s /q dist-electron
node scripts\build-store.cjs
if errorlevel 1 goto erreur
explorer sortie 2>nul
pause
exit /b 0
:erreur
echo.
echo *** Une erreur est survenue, voir les messages ci-dessus. ***
pause
exit /b 1
