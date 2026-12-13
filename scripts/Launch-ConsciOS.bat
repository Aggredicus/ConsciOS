@echo off
setlocal
pushd "%~dp0.." || exit /b 1
where wsl.exe >nul 2>&1
if errorlevel 1 (
  echo WSL2 is needed for the Linux launcher. See https://learn.microsoft.com/windows/wsl/install
  echo You can still use https://aggredicus.github.io/ConsciOS/local/workbench/ in Chrome.
  popd
  pause
  exit /b 1
)
echo Starting ConsciOS in your default WSL distribution.
echo LAN access from a phone depends on WSL networking and Windows firewall.
wsl.exe --exec bash ./scripts/Launch-ConsciOS.sh
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" echo Launcher stopped with code %RESULT%. Check the terminal above.
pause
exit /b %RESULT%
