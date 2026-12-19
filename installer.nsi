Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!ifdef LITE
!define EDITION "Lite"
!else
!define EDITION "Offline"
!endif
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PerchDesktop"
Name "Perch ${EDITION}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Perch"
RequestExecutionLevel user
!ifdef LITE
SetCompressor /SOLID lzma
!else
SetCompressor lzma
!endif
SetCompressorDictSize 8
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Perch ${EDITION}"
VIAddVersionKey "FileDescription" "Perch ${EDITION} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Perch"
!define MUI_ICON ".runtime\packaging\Perch.ico"
!define MUI_UNICON ".runtime\packaging\Perch.ico"
!ifdef WEB
!define MUI_WELCOMEPAGE_TEXT "Installs Perch Lite. Setup downloads and verifies five speech packs (204 MiB). Internet required unless the original ZIP archives are beside Setup. Quit Perch first."
!else ifdef LITE
!define MUI_WELCOMEPAGE_TEXT "Five local speech languages are included. Use NVIDIA online or download Qwen separately in Settings for offline answers. Select NVIDIA under AI answers in Settings to enable them.$\r$\n$\r$\nQuit Perch before installing."
!else
!define MUI_WELCOMEPAGE_TEXT "Includes five local speech languages and the Qwen answer model. NVIDIA is optional. Allow 3 GB free.$\r$\n$\r$\nQuit Perch before installing."
!endif
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Perch.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Var TestMode
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "Perch requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/VERIFYONLY" $1
  ${IfNot} ${Errors}
    StrCpy $TestMode 1
    StrCpy $INSTDIR "$EXEDIR\Test ${EDITION}"
  ${EndIf}
  IfFileExists "$INSTDIR\Perch.exe" 0 done
  IfFileExists "$INSTDIR\${EDITION}.installed" done
  MessageBox MB_OK "Uninstall the existing Perch edition before switching editions. Saved sessions stay on this PC." /SD IDOK
  Abort
  done:
FunctionEnd
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
!ifdef WEB
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "setup.py"
  File "web_speech.py"
  File /r "${STAGE}\resources\app\.runtime\python\*.*"
  DetailPrint "Preparing five speech packs (204 MB). Please wait..."
  nsExec::ExecToLog '"$PLUGINSDIR\python.exe" -B "$PLUGINSDIR\web_speech.py" "$EXEDIR\."'
  Pop $0
  StrCmp $0 0 +3
  MessageBox MB_OK "Speech pack verification failed. Check internet and disk space or use the full Lite installer." /SD IDOK
  Abort
  SetOutPath "$INSTDIR"
  File /r /x "vosk-model-small-*" "${STAGE}\*.*"
  ClearErrors
  !include "${WEB}\speech.nsh"
  Goto webDone
  webFailed:
  Abort "Could not install speech files. Check disk space."
  webDone:
!else
  File /r "${STAGE}\*.*"
!endif
!ifndef LITE
  SetOutPath "$INSTDIR\resources\app\.runtime"
  SetCompress off
  File ".runtime\assistant.gguf"
  SetCompress auto
!endif
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  FileOpen $0 "$INSTDIR\${EDITION}.installed" w
  FileWrite $0 "$TestMode"
  FileClose $0
  ${If} $TestMode != 1
    CreateShortcut "$SMPROGRAMS\Perch.lnk" "$INSTDIR\Perch.exe"
    CreateShortcut "$DESKTOP\Perch.lnk" "$INSTDIR\Perch.exe"
    WriteRegStr HKCU "${REGKEY}" "DisplayName" "Perch ${EDITION}"
    WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\Perch.exe"
    WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  ${EndIf}
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  IfFileExists "$INSTDIR\${EDITION}.installed" +2
  Abort
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    Delete "$SMPROGRAMS\Perch.lnk"
    Delete "$DESKTOP\Perch.lnk"
    DeleteRegKey HKCU "${REGKEY}"
  ${EndIf}
  !include "${REMOVE}"
  Delete "$INSTDIR\${EDITION}.installed"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
