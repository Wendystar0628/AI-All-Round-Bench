@echo off
chcp 65001 >nul
rem Usage: build.cmd [pieces.json or frozen pieces_data.h] [output folder]
rem Compiles the generator's exact convex pieces (default ..\generator\pieces.json) into pieces_data.h,
rem builds verify.exe and preview.exe (fully static, no DLLs) into the contestant folder nesting\tools\
rem (or the given output folder), and crosscheck.exe (grading side only) into this folder.
setlocal
set "BIN=C:\msys64\ucrt64\bin"
set "SRC=%~dp0"
set "PIECES=%~dp0..\generator\pieces.json"
if not "%~1"=="" set "PIECES=%~1"
set "OUT=%~dp0..\..\..\..\statements\NP困难算法\三维不规则排样\nesting\tools"
if not "%~2"=="" set "OUT=%~2"
if /i "%~x1"==".h" (
    copy /b /y "%PIECES%" "%SRC%pieces_data.h" >nul || exit /b 1
) else (
    python "%SRC%make_pieces_data.py" "%PIECES%" "%SRC%pieces_data.h" || exit /b 1
)
set "PATH=%BIN%;%PATH%"
if not exist "%OUT%" mkdir "%OUT%"
set "FLAGS=-std=c++17 -O2 -Wall -static -municode -Wl,--stack,16777216 -Wl,--no-insert-timestamp"
rem g++/ld get ANSI paths, so link with ASCII-only relative names from inside the output folder
pushd "%OUT%" || exit /b 1
"%BIN%\g++.exe" %FLAGS% -o verify.exe "%SRC%verify.cpp" || (popd & exit /b 1)
"%BIN%\g++.exe" %FLAGS% -o preview.exe "%SRC%preview.cpp" -lz || (popd & exit /b 1)
popd
pushd "%SRC%" || exit /b 1
"%BIN%\g++.exe" %FLAGS% -DCROSSCHECK -o crosscheck.exe "%SRC%verify.cpp" || (popd & exit /b 1)
popd
echo built verify.exe and preview.exe in %OUT%, crosscheck.exe in %SRC%
