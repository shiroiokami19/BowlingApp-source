@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Envoi vers GitHub

rem === Adresse de ton depot GitHub ^(a changer seulement si tu changes de depot^) ===
set "REPO=https://github.com/shiroiokami19/BowlingApp.git"

echo ==========================================
echo   Envoi du projet vers GitHub
echo ==========================================
echo.
echo Ce dossier fait foi : GitHub sera mis exactement dans le meme etat.
echo Les fichiers lourds ^(node_modules, installeurs, APK...^) ne sont jamais envoyes.
echo.

where git >nul 2>&1
if errorlevel 1 goto nogit

if not exist ".git" (
  git init >nul
  git symbolic-ref HEAD refs/heads/main
)

set "GN="
set "GE="
for /f "delims=" %%A in ('git config user.name') do set "GN=%%A"
for /f "delims=" %%A in ('git config user.email') do set "GE=%%A"
if "%GN%"=="" git config user.name "shiroiokami19"
if "%GE%"=="" git config user.email "shiroiokami19@users.noreply.github.com"

git remote remove origin >nul 2>&1
git remote add origin "%REPO%"

rem La cle de signature ne doit jamais etre sur GitHub : on la retire du suivi si elle y a ete envoyee un jour
git rm -r -q --cached android-signing >nul 2>&1
git rm -q --cached package-lock.json >nul 2>&1
git add -A
git commit -m "Mise a jour %date% %time%" >nul 2>&1
git branch -M main

echo Envoi en cours... ^(la premiere fois, une fenetre de connexion GitHub s'ouvre : connecte-toi^)
echo.
git push -u origin main --force
if errorlevel 1 goto erreur

echo.
echo ==========================================
echo   TERMINE : le projet est sur GitHub.
echo ==========================================
echo La page "Actions" va s'ouvrir : la compilation des mises a jour demarre toute seule.
start "" "%REPO:.git=%/actions"
goto fin

:nogit
echo Git n'est pas installe sur ce PC ^(gratuit, necessaire une seule fois^).
set "REP="
set /p REP=Je l'installe maintenant avec Windows ? Tape O puis Entree : 
if /i not "%REP%"=="O" goto fin
winget install --id Git.Git -e --source winget
if errorlevel 1 (
  echo.
  echo Installation automatique impossible. Telecharge Git sur https://git-scm.com/download/win puis relance ce fichier.
  goto fin
)
echo.
echo Git est installe. FERME cette fenetre, puis relance Envoyer-sur-GitHub.bat.
goto fin

:erreur
echo.
echo *** L'envoi a echoue. ***
echo - Connecte-toi a GitHub quand la fenetre s'ouvre, puis relance ce fichier.
echo - Verifie que le depot existe : %REPO:.git=%
echo - Verifie ta connexion Internet.

:fin
echo.
pause
