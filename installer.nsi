Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!ifdef WEB
!include "nsDialogs.nsh"
Var SetupMode
Var ApiRadio
Var LocalRadio
!endif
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
!define MUI_WELCOMEPAGE_TEXT "Choose API mode or download local models during setup. You can change this later in Settings. Quit Perch before installing."
!else ifdef LITE
!define MUI_WELCOMEPAGE_TEXT "Five local speech languages are included. Use NVIDIA online or download Qwen separately in Settings for offline answers. Select NVIDIA under AI answers in Settings to enable them.$\r$\n$\r$\nQuit Perch before installing."
!else
!define MUI_WELCOMEPAGE_TEXT "Includes five local speech languages and the Qwen answer model. NVIDIA is optional. Allow 3 GB free.$\r$\n$\r$\nQuit Perch before installing."
!endif
!insertmacro MUI_PAGE_WELCOME
!ifdef WEB
Page custom ModePage ModeLeave
Function ModePage
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 30u "Choose how Perch runs. You can switch later in Settings."
  Pop $0
  ${NSD_CreateRadioButton} 0 38u 100% 18u "NVIDIA API - no local model download"
  Pop $ApiRadio
  ${NSD_CreateRadioButton} 0 62u 100% 18u "Local models - download speech and Qwen during setup"
  Pop $LocalRadio
  ${If} $SetupMode == "local"
    ${NSD_Check} $LocalRadio
  ${Else}
    ${NSD_Check} $ApiRadio
  ${EndIf}
  nsDialogs::Show
FunctionEnd
Function ModeLeave
  ${NSD_GetState} $LocalRadio $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $SetupMode "local"
  ${Else}
    StrCpy $SetupMode "api"
  ${EndIf}
FunctionEnd
!endif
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
  File /r "${STAGE}\*.*"
  ${If} $SetupMode == "local"
    DetailPrint "Downloading local speech and answer models. Please wait..."
    nsExec::ExecToLog '"$INSTDIR\resources\app\.runtime\python\python.exe" -B "$INSTDIR\resources\app\model_setup.py" "$LOCALAPPDATA\Perch\Models" --speech --answers --cache "$EXEDIR"'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK "Model download failed. Check internet and disk space, then run setup again." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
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
!ifdef WEB
  FileOpen $0 "$INSTDIR\Web.installed" w
  FileClose $0
  IfSilent keepMode
  ${If} $SetupMode == "local"
    FileOpen $0 "$INSTDIR\LocalSetup.installed" w
    FileClose $0
  ${Else}
    Delete "$INSTDIR\LocalSetup.installed"
  ${EndIf}
  keepMode:
!else
  Delete "$INSTDIR\Web.installed"
!endif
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
  Delete "$INSTDIR\Web.installed"
  Delete "$INSTDIR\LocalSetup.installed"
  Delete "$INSTDIR\${EDITION}.installed"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
