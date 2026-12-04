@echo off
chcp 65001 >nul
title Amin-Lab -Pro
setlocal EnableDelayedExpansion
cd /d "%~dp0"
if not defined PORT set "PORT=3000"
if not defined HOST set "HOST=0.0.0.0"

rem المسار المضمّن قد يحتوي مسافة (Program Files) — نتحقق منه بـ if exist لا بـ where
set "NODE_EXE=%~dp0runtime\node.exe"
if not exist "!NODE_EXE!" (
  set "NODE_EXE=node"
  where node >nul 2>nul
  if errorlevel 1 (
    echo [خطأ] لم يُعثر على Node.js ^(لا المضمّن ولا المثبت على النظام^).
    pause
    exit /b 1
  )
)
for /f "delims=" %%v in ('"!NODE_EXE!" -v') do set "NODE_VERSION=%%v"
echo Node.js !NODE_VERSION! (!NODE_EXE!)

if not exist "node_modules" (
  echo [تحذير] مجلد التبعيات node_modules مفقود — المثبت يضمّنه عادةً.
  echo محاولة إعادة التثبيت ^(يتطلب اتصالاً بالإنترنت^)...
  if exist "%~dp0runtime\npm.cmd" (
    call "%~dp0runtime\npm.cmd" install --omit=dev --no-audit --no-fund
  ) else (
    call npm install --omit=dev --no-audit --no-fund
  )
  if errorlevel 1 (
    echo.
    echo [خطأ] فشل تثبيت التبعيات. أعد تثبيت التطبيق من ملف الإعداد.
    pause
    exit /b 1
  )
)

if not exist "server\dist\launch.js" (
  echo [خطأ] لم يُعثر على server\dist\launch.js — الحزمة غير مكتملة.
  echo أعد تثبيت التطبيق من ملف الإعداد ^(Setup.exe^).
  pause
  exit /b 1
)

echo.
rem بيانات المستخدم (DB/backups/overlay) خارج Program Files (صلاحيات/أمان)
if not defined DATA_DIR set "DATA_DIR=%LOCALAPPDATA%\Amin-Lab Genie"
if not exist "!DATA_DIR!" mkdir "!DATA_DIR!"

echo بدء Amin-Lab -Pro ...
"!NODE_EXE!" "server\dist\launch.js"
if errorlevel 1 (
  echo.
  echo تعذر تشغيل Amin-Lab. راجع رسالة الخطأ أعلاه.
  pause
)
