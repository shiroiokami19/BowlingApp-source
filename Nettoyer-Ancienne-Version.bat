@echo off
chcp 65001 >nul
title Nettoyage de l'ancienne installation
echo ================================================
echo   Nettoyage de l'ancienne version de l'appli PC
echo ================================================
echo.
echo Tes scores NE sont PAS supprimes : seuls les fichiers de l'ancien programme le sont.
echo.
echo [1/4] Processus Bowling actuellement actifs ^(chemin = d'ou ils viennent^) :
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Bowling*' }; if ($p) { $p | Select-Object ProcessId,Name,ExecutablePath | Format-List | Out-String -Width 220 } else { 'Aucun.' }"
echo.
echo [2/4] Fermeture de force...
taskkill /F /T /IM "Bowling Score Analytics.exe" >nul 2>&1
taskkill /F /T /IM "Bowling Analytics.exe" >nul 2>&1
timeout /t 2 /nobreak >nul
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Bowling*' }; if ($p) { 'ATTENTION : encore actif :'; $p | Select-Object ProcessId,Name,ExecutablePath | Format-List | Out-String -Width 220 } else { 'OK : plus aucun processus.' }"
echo.
echo Si un processus est encore actif : relance ce fichier en administrateur
echo ^(clic droit ^> Executer en tant qu'administrateur^), ou redemarre le PC.
echo.
set "OK="
set /p OK=[3/4] Supprimer l'ancien programme installe ? Tape O puis Entree : 
if /i not "%OK%"=="O" goto fin
echo.
echo [4/4] Suppression de l'ancienne installation...
if exist "%LOCALAPPDATA%\Programs\Bowling Score Analytics" rmdir /s /q "%LOCALAPPDATA%\Programs\Bowling Score Analytics"
if exist "%LOCALAPPDATA%\Programs\bowling-app" rmdir /s /q "%LOCALAPPDATA%\Programs\bowling-app"
powershell -NoProfile -Command "Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue | Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -like 'Bowling Score Analytics*' } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue"
powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'; foreach ($f in @($d,$s)) { Get-ChildItem $f -Filter 'Bowling Score Analytics*.lnk' -ErrorAction SilentlyContinue | Remove-Item -Force }"
if exist "%LOCALAPPDATA%\Programs\Bowling Score Analytics" (
  echo Impossible de tout supprimer : un fichier est encore utilise. Redemarre le PC puis relance ce fichier.
) else (
  echo Termine. Tu peux maintenant lancer le nouvel installeur.
)
:fin
echo.
pause
