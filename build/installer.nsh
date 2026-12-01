; Fermeture de l'application avant installation : silencieuse, sans boîte de dialogue bloquante.
!macro customInit
  nsExec::Exec `taskkill /f /t /im "${APP_EXECUTABLE_FILENAME}"`
  Pop $R9
!macroend

!macro customCheckAppRunning
  DetailPrint "Fermeture de ${PRODUCT_NAME}..."
  nsExec::Exec `taskkill /f /t /im "${APP_EXECUTABLE_FILENAME}"`
  Pop $R9
  Sleep 1500
!macroend
