@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Bowling Analytics - Build

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js n'est pas installe ou pas dans le PATH.
  pause
  exit /b 1
)

if /i "%~1"=="exe" goto do1
if /i "%~1"=="apk" goto do2
if /i "%~1"=="3" goto do3
if /i "%~1"=="both" goto do3
if /i "%~1"=="lesdeux" goto do3
if /i "%~1"=="maj" goto do4
if /i "%~1"=="jdk" goto dojdk

:menu
cls
echo ===============================
echo   Bowling Analytics - Build
echo ===============================
echo.
echo   1. Creer l'installeur Windows .exe
echo   2. Creer l'APK Android
echo   3. Les deux
echo   4. Preparer une mise a jour ^(fichiers a publier^)
echo   5. Quitter
echo.
set "choix="
set /p choix=Ton choix : 
if "%choix%"=="1" goto do1
if "%choix%"=="2" goto do2
if "%choix%"=="3" goto do3
if "%choix%"=="4" goto do4
if "%choix%"=="5" exit /b 0
goto menu

:do1
call :exe
if errorlevel 1 goto erreur
goto fin

:do2
call :apk
if errorlevel 1 goto erreur
goto fin

:dojdk
call :jdk
exit /b %errorlevel%

:do4
call :install
if errorlevel 1 goto erreur
call :updatecfg
call node scripts\make-bundle.cjs
if errorlevel 1 goto erreur
if not exist sortie mkdir sortie
if exist sortie\mise-a-jour rmdir /s /q sortie\mise-a-jour
xcopy /e /i /q bundle-out sortie\mise-a-jour >nul
echo.
echo OK : fichiers de mise a jour dans sortie\mise-a-jour
echo A mettre a l'adresse indiquee dans update.json.
goto fin

:do3
call :exe
if errorlevel 1 goto erreur
call :apk
if errorlevel 1 goto erreur
goto fin

:install
echo.
echo [npm install] Verification des dependances...
call npm install --no-audit --no-fund
if errorlevel 1 exit /b 1
exit /b 0

:updatecfg
rem Adresse des mises a jour (update.json) : demandee une seule fois
set "UPD="
for /f "delims=" %%B in ('node scripts\get-update.cjs') do set "UPD=%%B"
if not "%UPD%"=="" (
  echo Adresse des mises a jour : %UPD%
  exit /b 0
)
echo.
echo Les mises a jour automatiques ne sont pas encore configurees.
echo Entre l'adresse GitHub de ton depot ^(exemple : monpseudo/bowling-app^)
echo ou l'adresse de ton site de mises a jour. Laisse vide pour ignorer.
set "REPO="
set /p REPO=Adresse : 
if "%REPO%"=="" (
  echo Mises a jour desactivees pour cette version.
  exit /b 0
)
node scripts\set-update.cjs "%REPO%"
exit /b 0

:jdk
rem JDK 17 portable dans le projet : evite tout conflit avec le Java du PC
if exist "%~dp0jdk17\bin\java.exe" goto jdkok
echo.
echo [Java 17] Telechargement d'un JDK 17 portable, environ 180 Mo, une seule fois...
if exist "%~dp0jdk17tmp" rmdir /s /q "%~dp0jdk17tmp"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse' -OutFile '%~dp0jdk17.zip'; Expand-Archive -Force -Path '%~dp0jdk17.zip' -DestinationPath '%~dp0jdk17tmp'"
if errorlevel 1 exit /b 1
for /d %%D in ("%~dp0jdk17tmp\jdk-*") do move "%%D" "%~dp0jdk17" >nul
del "%~dp0jdk17.zip" >nul 2>&1
rmdir /s /q "%~dp0jdk17tmp" >nul 2>&1
if not exist "%~dp0jdk17\bin\java.exe" exit /b 1
:jdkok
set "JAVA_HOME=%~dp0jdk17"
set "PATH=%~dp0jdk17\bin;%PATH%"
exit /b 0

:exe
echo.
echo === Creation de l'installeur Windows ===
call :install
if errorlevel 1 exit /b 1
call :updatecfg
rem Nettoyage : repartir de zero pour ne jamais melanger d'anciens fichiers
if exist dist-electron rmdir /s /q dist-electron
if exist dist rmdir /s /q dist
if exist sortie del /q sortie\Bowling-Analytics-Setup-*.exe >nul 2>&1
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call npm run build:exe
if errorlevel 1 exit /b 1
if not exist sortie mkdir sortie
copy /y dist-electron\*.exe sortie\ >nul
echo.
echo OK : installeur pret dans le dossier sortie :
dir /b sortie\Bowling-Analytics-Setup-*.exe
exit /b 0

:apk
echo.
echo === Creation de l'APK Android ===
call :install
if errorlevel 1 exit /b 1

call :updatecfg
set "SDK=%ANDROID_HOME%"
if "%SDK%"=="" set "SDK=%ANDROID_SDK_ROOT%"
if "%SDK%"=="" set "SDK=%LOCALAPPDATA%\Android\Sdk"
if not exist "%SDK%" (
  echo SDK Android introuvable. Installe Android Studio et lance-le une fois
  echo pour qu'il telecharge le SDK, puis relance ce script.
  exit /b 1
)
echo SDK Android : %SDK%

call :jdk
if errorlevel 1 (
  echo Impossible d'obtenir Java 17. Verifie ta connexion internet.
  exit /b 1
)
echo Java utilise :
call java -version

call npm run build
if errorlevel 1 exit /b 1
call npx cap telemetry off >nul 2>&1
if not exist android call npx cap add android
if errorlevel 1 exit /b 1
node scripts\patch-android.cjs
if errorlevel 1 exit /b 1
call npx cap sync android
if errorlevel 1 exit /b 1

set "SDKP=%SDK:\=/%"
> android\local.properties echo sdk.dir=%SDKP%

if not exist android-signing\bowling.keystore (
  echo.
  echo Cle de signature Android absente : lance d'abord Creer-Cle-Android.bat
  exit /b 1
)
if exist android-signing\mot-de-passe.txt set /p BOWLING_KEYSTORE_PASSWORD=<android-signing\mot-de-passe.txt
if not defined BOWLING_KEYSTORE_PASSWORD (
  echo.
  echo Mot de passe de la cle introuvable : android-signing\mot-de-passe.txt
  exit /b 1
)

pushd android
call gradlew.bat --stop >nul 2>&1
call gradlew.bat assembleRelease
set "ERR=%errorlevel%"
popd
if not "%ERR%"=="0" exit /b 1

if not exist sortie mkdir sortie
copy /y android\app\build\outputs\apk\release\app-release.apk sortie\bowling-analytics.apk >nul
echo.
echo OK : APK copie dans le dossier sortie.
exit /b 0

:erreur
echo.
echo *** Une erreur est survenue, voir les messages ci-dessus. ***
if not "%~1"=="" exit /b 1
pause
exit /b 1

:fin
echo.
echo Termine. Les fichiers sont dans le dossier sortie.
explorer sortie 2>nul
if not "%~1"=="" exit /b 0
pause
exit /b 0
