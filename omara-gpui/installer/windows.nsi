!include "MUI2.nsh"

Name "Omara Private Browser"
OutFile "Omara-Private-Browser-Setup.exe"
InstallDir "$LOCALAPPDATA\Omara Private Browser"
InstallDirRegKey HKCU "Software\Omara Private Browser" "InstallDir"
RequestExecutionLevel user
Unicode true
SetCompressor /SOLID lzma

!define MUI_ICON "..\..\build\icon.ico"
!define MUI_UNICON "..\..\build\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\omara-browser.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Omara Private Browser"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
  SetOutPath "$INSTDIR"
  File "..\target\release\omara-browser.exe"
  File "..\..\build\icon.ico"

  CreateShortcut "$DESKTOP\Omara Private Browser.lnk" "$INSTDIR\omara-browser.exe" "" "$INSTDIR\icon.ico" 0
  CreateDirectory "$SMPROGRAMS\Omara Private Browser"
  CreateShortcut "$SMPROGRAMS\Omara Private Browser\Omara Private Browser.lnk" "$INSTDIR\omara-browser.exe" "" "$INSTDIR\icon.ico" 0
  CreateShortcut "$SMPROGRAMS\Omara Private Browser\Uninstall Omara.lnk" "$INSTDIR\Uninstall.exe"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Omara Private Browser" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "DisplayName" "Omara Private Browser"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "DisplayVersion" "2.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "Publisher" "Omar Hawraz"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Omara Private Browser.lnk"
  RMDir /r "$SMPROGRAMS\Omara Private Browser"
  Delete "$INSTDIR\omara-browser.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmaraPrivateBrowser"
  DeleteRegKey HKCU "Software\Omara Private Browser"
SectionEnd
