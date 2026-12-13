# Run from the project root after assembleRelease on Windows.
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'MyLife-Signing'
$key = Join-Path $folder 'life.p12'
$password = Join-Path $folder 'password.dpapi'
$unsigned = 'android/app/build/outputs/apk/release/app-release-unsigned.apk'
$signer = Join-Path $env:ANDROID_HOME 'build-tools/35.0.0/apksigner.bat'
if (!(Test-Path $unsigned)) { throw 'Build release first' }
if (!(Test-Path $folder)) { New-Item -ItemType Directory $folder | Out-Null }
try {
    if (!(Test-Path $password) -and !(Test-Path $key)) {
        $bytes = New-Object byte[] 32
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $env:LIFE_STORE_PASS = [Convert]::ToBase64String($bytes)
        ConvertTo-SecureString $env:LIFE_STORE_PASS -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $password
        & "$env:JAVA_HOME/bin/keytool.exe" -genkeypair -storetype PKCS12 -keystore $key -storepass:env LIFE_STORE_PASS -alias life -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=My Life Android'
        if ($LASTEXITCODE) { throw 'Key generation failed' }
    } else {
        $secure = Get-Content $password | ConvertTo-SecureString
        $env:LIFE_STORE_PASS = [Net.NetworkCredential]::new('', $secure).Password
    }
    & $signer sign --ks $key --ks-pass env:LIFE_STORE_PASS --out MyLife.apk $unsigned
    if ($LASTEXITCODE) { throw 'Signing failed' }
    & $signer verify --verbose MyLife.apk
    if ($LASTEXITCODE) { throw 'Signature check failed' }
    Get-FileHash MyLife.apk
} finally {
    Remove-Item Env:LIFE_STORE_PASS -ErrorAction SilentlyContinue
}
