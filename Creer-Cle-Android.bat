@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Creation de la cle de signature Android
echo ================================================
echo   Cle de signature Android ^(a faire UNE SEULE fois^)
echo ================================================
echo.
set "EXISTE="
if exist android-signing\bowling.keystore (
  echo Une cle existe deja : android-signing\bowling.keystore
  echo La remplacer empecherait les telephones deja installes de se mettre a jour.
  set "EXISTE=1"
  set "OK="
  set /p OK=Tape REMPLACER pour la remplacer, ou appuie sur Entree pour garder l'actuelle : 
)
if defined EXISTE if /i not "%OK%"=="REMPLACER" goto fin
call "%~dp0build.bat" jdk
if errorlevel 1 goto erreur
if not exist android-signing mkdir android-signing
if exist android-signing\bowling.keystore del /q android-signing\bowling.keystore

rem Mot de passe aleatoire et solide, jamais ecrit dans le projet
powershell -NoProfile -Command "$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ([Convert]::ToBase64String($b) -replace '[^a-zA-Z0-9]','') | Set-Content -NoNewline -Encoding ascii 'android-signing\mot-de-passe.txt'"
set "KSPASS="
set /p KSPASS=<android-signing\mot-de-passe.txt
if not defined KSPASS goto erreur

"%~dp0jdk17\bin\keytool.exe" -genkeypair -keystore android-signing\bowling.keystore -alias bowling -keyalg RSA -keysize 2048 -validity 36500 -storepass "%KSPASS%" -keypass "%KSPASS%" -dname "CN=Bowling Analytics"
if errorlevel 1 goto erreur

rem Fichiers a copier dans les secrets GitHub
powershell -NoProfile -Command "[Convert]::ToBase64String([IO.File]::ReadAllBytes('android-signing\bowling.keystore')) | Set-Content -NoNewline -Encoding ascii 'android-signing\SECRET_ANDROID_KEYSTORE_B64.txt'"
copy /y android-signing\mot-de-passe.txt android-signing\SECRET_ANDROID_KEYSTORE_PASSWORD.txt >nul
set "KSPASS="

echo.
echo ================================================
echo   CLE CREEE
echo ================================================
echo Dossier : android-signing ^(il n'est JAMAIS envoye sur GitHub^)
echo.
echo 1. SAUVEGARDE ce dossier android-signing ailleurs ^(cle USB, cloud prive^).
echo    Si tu perds la cle, tu ne pourras plus mettre a jour l'appli Android.
echo 2. Dans GitHub : depot ^> Settings ^> Secrets and variables ^> Actions ^> New repository secret
echo      Nom : ANDROID_KEYSTORE_B64       Valeur : contenu de SECRET_ANDROID_KEYSTORE_B64.txt
echo      Nom : ANDROID_KEYSTORE_PASSWORD  Valeur : contenu de SECRET_ANDROID_KEYSTORE_PASSWORD.txt
echo    ^(ouvre chaque fichier dans le Bloc-notes, Ctrl+A, Ctrl+C, colle dans GitHub^)
echo 3. Ne partage ces fichiers avec personne.
echo.
explorer android-signing
goto fin

:erreur
echo.
echo *** Une erreur est survenue, voir les messages ci-dessus. ***

:fin
echo.
pause
