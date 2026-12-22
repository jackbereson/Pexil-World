param(
    [Parameter(Mandatory = $true)][string]$RunDirectory,
    [Parameter(Mandatory = $true)][string]$Engine,
    [ValidateRange(1, 365)][int]$CheckpointEvery = 30,
    [string[]]$Terrain = @('inland', 'coastal', 'highland', 'floodplain')
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$directory = (Resolve-Path -LiteralPath $RunDirectory).Path
$executable = (Resolve-Path -LiteralPath $Engine).Path
$manifest = Join-Path $directory 'runs.json'
$runs = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

foreach ($run in $runs) {
    if ($run.terrain -notin $Terrain) { continue }
    $latest = (Get-Content -LiteralPath $run.report -Raw | ConvertFrom-Json).samples[-1]
    if ($latest.day -ge $run.days) { continue }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($run.pid)" -ErrorAction SilentlyContinue
    if ($process -and $process.CommandLine -match 'advisor-long-play\.mjs' -and $process.CommandLine.Contains($run.report)) {
        $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($run.pid)" |
            Where-Object { $_.Name -like 'long_play_bridge*' }
        Stop-Process -Id $run.pid
        foreach ($child in $children) { Stop-Process -Id $child.ProcessId -ErrorAction SilentlyContinue }
    }

    # The runner publishes a pair and retains its predecessor. Validate both
    # the encoded state and the report metadata before replacing a running job.
    $resume = $null
    foreach ($suffix in @('', '.previous')) {
        $snapshot = $run.checkpoint + $suffix
        $report = $run.report + $suffix
        if (!(Test-Path -LiteralPath $snapshot) -or !(Test-Path -LiteralPath $report)) { continue }
        $sample = (Get-Content -LiteralPath $report -Raw | ConvertFrom-Json).samples[-1]
        if ((Get-Item -LiteralPath $snapshot).Length -ne $sample.snapshotBytes) { continue }
        $request = @{ op = 'load'; path = $snapshot; size = $sample.size; count = $sample.residents } | ConvertTo-Json -Compress
        $reply = $request | & $executable
        if ($LASTEXITCODE -ne 0 -or !(($reply | ConvertFrom-Json).valid)) { continue }
        $resume = Join-Path $directory "$($run.terrain)-day-$($sample.day)-$stamp"
        Copy-Item -LiteralPath $snapshot -Destination "$resume.bin"
        Copy-Item -LiteralPath $report -Destination "$resume.json"
        break
    }
    if (!$resume) { throw "No valid checkpoint/report pair for $($run.terrain)" }

    $env:PEXI_NATIVE_PLAYTEST = $executable
    $env:PEXI_EXPAND = '1'
    $env:PEXI_STOP_SIZE = '0'
    $env:PEXI_CHECKPOINT_EVERY = "$CheckpointEvery"
    $env:PEXI_RESUME = "$resume.bin"
    $env:PEXI_RESUME_REPORT = "$resume.json"
    $env:PEXI_CHECKPOINT = $run.checkpoint
    $run.resume = $env:PEXI_RESUME
    $run | Add-Member -NotePropertyName resumeReport -NotePropertyValue $env:PEXI_RESUME_REPORT -Force
    $run.log = Join-Path $directory "$($run.terrain)-$stamp.log"
    $run.errorLog = Join-Path $directory "$($run.terrain)-$stamp.err"
    $job = Start-Process -FilePath (Get-Command node).Source -ArgumentList @('bench/advisor-long-play.mjs', "$($run.days)", "`"$($run.report)`"", '12') `
        -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $run.log -RedirectStandardError $run.errorLog -PassThru
    $run.pid = $job.Id
    $run.started = (Get-Date).ToString('o')
    $run | Add-Member -NotePropertyName engine -NotePropertyValue $executable -Force
    $runs | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$manifest.next"
    Move-Item -LiteralPath "$manifest.next" -Destination $manifest -Force
    Write-Output "$($run.terrain): resumed day $($sample.day), $($sample.size)x$($sample.size), PID $($job.Id)"
}
