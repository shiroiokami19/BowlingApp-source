@echo off
chcp 65001 >nul
echo Fermeture de toutes les instances de l'application...
taskkill /F /T /IM "Bowling Analytics.exe" >nul 2>&1
taskkill /F /T /IM "Bowling Score Analytics.exe" >nul 2>&1
echo Termine. Si l'installeur affiche encore le message, lance Nettoyer-Ancienne-Version.bat.
pause
