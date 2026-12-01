@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Preparation du dossier pour GitHub
echo Creation du dossier "github-upload" avec uniquement les fichiers utiles...
echo ^(sans node_modules, jdk17, installeurs, APK... qui sont trop lourds pour GitHub^)
echo ^(sans la cle de signature Android, les mots de passe ni les fichiers SECRET_...^)
echo.
if exist github-upload rmdir /s /q github-upload
robocopy "%~dp0." "%~dp0github-upload" /E /XD node_modules jdk17 jdk17tmp android android-signing dist dist-electron sortie bundle-out github-upload .git /XF *.zip *.exe *.apk *.aab *.appx *.msix *.blockmap *.keystore *.jks *.p12 mot-de-passe.txt SECRET_*.txt >nul
if errorlevel 8 goto erreur
powershell -NoProfile -Command "$bad = Get-ChildItem 'github-upload' -Recurse -File -Force | Where-Object { $_.Name -like 'SECRET_*' -or $_.Name -eq 'mot-de-passe.txt' -or $_.Extension -in '.keystore','.jks','.p12' }; if ($bad) { Write-Host 'ARRET : fichiers sensibles detectes :'; $bad | ForEach-Object { Write-Host (' - ' + $_.FullName) }; exit 1 }"
if errorlevel 1 goto erreur
powershell -NoProfile -Command "$f = Get-ChildItem 'github-upload' -Recurse -File -Force; $big = $f | Where-Object { $_.Length -gt 25MB }; Write-Host ('Fichiers : ' + $f.Count + '  |  Taille totale : ' + [math]::Round((($f | Measure-Object Length -Sum).Sum)/1MB,2) + ' Mo'); if ($big) { Write-Host 'TROP GROS pour GitHub (limite 25 Mo par fichier) :'; $big | ForEach-Object { Write-Host (' - ' + $_.Name + ' : ' + [math]::Round($_.Length/1MB,1) + ' Mo') } } else { Write-Host 'Aucun fichier de plus de 25 Mo : OK.' }; if ($f.Count -gt 100) { Write-Host 'ATTENTION : plus de 100 fichiers. GitHub en accepte 100 a la fois : envoyez en 2 fois, ou utilisez GitHub Desktop.' }"
echo.
echo Etape suivante : ouvre le dossier github-upload, fais Ctrl+A ^(tout selectionner^),
echo puis glisse TOUT son contenu dans la page "Upload files" de GitHub.
echo ^(Si le dossier .github n'apparait pas dans la liste de GitHub : utilise plutot Envoyer-sur-GitHub.bat^)
explorer github-upload
pause
exit /b 0
:erreur
echo.
echo *** Une erreur est survenue pendant la copie. ***
pause
exit /b 1
