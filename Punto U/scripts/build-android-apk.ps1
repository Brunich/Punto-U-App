$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$env:JAVA_HOME = "C:\Users\bruni\AndroidDev\jdk"
$env:ANDROID_HOME = "C:\Users\bruni\AndroidDev\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:ANDROID_HOME\platform-tools;$env:Path"

Set-Location $projectRoot
npm run android:sync

Set-Location (Join-Path $projectRoot "android")
.\gradlew.bat assembleDebug

Set-Location $projectRoot
Copy-Item -LiteralPath "android\app\build\outputs\apk\debug\app-debug.apk" -Destination "PuntoU-debug.apk" -Force
Write-Host "APK listo: $projectRoot\PuntoU-debug.apk"
