@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0.." || exit /b 1
set "JVM=java.exe"
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "JVM=%JAVA_HOME%\bin\java.exe"
for /d %%D in ("%ProgramFiles%\Eclipse Adoptium\jdk-21*") do if exist "%%~fD\bin\javac.exe" set "JVM=%%~fD\bin\java.exe"
"%JVM%" -Dfile.encoding=UTF-8 -cp "Battlecode2025\engine\battlecode25-java-3.1.0.jar" "Battlecode2025\Battle.java" "%~1" "%~2" "%~3"
set "RC=%ERRORLEVEL%"
popd
exit /b %RC%
