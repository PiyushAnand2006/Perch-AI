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
SetCompressor zlib
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Perch ${EDITION}"
VIAddVersionKey "FileDescription" "Perch ${EDITION} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Perch"
!define MUI_ICON ".runtime\packaging\Perch.ico"
!define MUI_UNICON ".runtime\packaging\Perch.ico"
!ifdef LITE
!define MUI_WELCOMEPAGE_TEXT "Five local speech languages are included. AI answers require internet access and your NVIDIA API key. Select NVIDIA under AI answers in Settings to enable them.$\r$\n$\r$\nQuit Perch before installing."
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
  File /r "${STAGE}\*.*"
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
