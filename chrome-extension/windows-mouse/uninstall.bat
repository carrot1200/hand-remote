@echo off
rem Removes the Hand Remote mouse helper.
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.handremote.mouse" /f
rmdir /s /q "%LOCALAPPDATA%\HandRemote"
echo Removed. Hand Remote will use the pointer inside web pages again.
pause
