@echo off
chcp 65001 >nul
title Amin-Lab -Pro
setlocal
cd /d "%~dp0"

set "NODE_EXE=%~dp0runtime\node.exe"
if not exist "%NODE_EXE%" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [خطأ] لم يُعثر على Node.js. أعد تثبيت التطبيق.
    pause
    exit /b 1
  )
  set "NODE_EXE=node"
)
if not exist "server\dist\launch.js" (
  echo [خطأ] ملفات التطبيق غير مكتملة. أعد تثبيت التطبيق.
  pause
  exit /b 1
)
"%NODE_EXE%" "server\dist\launch.js"
if errorlevel 1 (
  echo.
  echo تعذر تشغيل Amin-Lab. راجع رسالة الخطأ أعلاه.
  pause
)
