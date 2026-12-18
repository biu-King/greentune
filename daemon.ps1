$ErrorActionPreference = "Continue"
$cpolarExe = "D:\Users\李炳辉biubiu\Documents\Trae-CN\temp_20261216_01\cpolar_bin\cpolar\cpolar.exe"
$cpolarWd  = Split-Path $cpolarExe
$jarExe    = "D:\Users\李炳辉biubiu\Documents\Trae-CN\temp_20261216_01\server\target\greentune-server-1.0.0.jar"
$javaWd    = "D:\Users\李炳辉biubiu\Documents\Trae-CN\temp_20261216_01\server"

Write-Host "=== GreenTune Dual Daemon Started $(Get-Date) ==="

function Start-Cpolar {
    if (-not (Get-Process cpolar -ErrorAction SilentlyContinue)) {
        Write-Host "$(Get-Date -Format 'HH:mm:ss') [cpolar] STARTING..."
        Start-Process -FilePath $cpolarExe -ArgumentList "http","9090","-log","stdout","-log-level","INFO" -WorkingDirectory $cpolarWd -WindowStyle Hidden
        Start-Sleep 8
        $p = Get-Process cpolar -ErrorAction SilentlyContinue
        Write-Host "$(Get-Date -Format 'HH:mm:ss') [cpolar] PID=$($p.Id)"
    }
}

function Start-Java {
    if (-not (Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*greentune*' })) {
        $javaAlive = $false
        try { $r = Invoke-WebRequest -Uri "http://localhost:9090/api/netease/newsongs?limit=1" -TimeoutSec 2 -UseBasicParsing; $javaAlive = $true } catch {}
        if (-not $javaAlive) {
            Write-Host "$(Get-Date -Format 'HH:mm:ss') [java] STARTING..."
            Start-Process java -ArgumentList "-Xms256m","-Xmx1024m","-Dserver.port=9090","-jar",$jarExe -WorkingDirectory $javaWd -WindowStyle Hidden
        }
    }
}

# initial start
Start-Cpolar
Start-Java

while ($true) {
    Start-Cpolar
    Start-Java
    Start-Sleep 10
}
