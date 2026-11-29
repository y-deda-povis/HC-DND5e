param([string]$OutputDirectory)

$ErrorActionPreference = 'Stop'
$moduleRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$manifest = Get-Content -Raw -LiteralPath (Join-Path $moduleRoot 'module.json') | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $outputRoot = Split-Path $moduleRoot -Parent
} else {
    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    $outputRoot = (Resolve-Path -LiteralPath $OutputDirectory).Path
}
$zipName = "$($manifest.id)-v$($manifest.version).zip"
$zipPath = Join-Path $outputRoot $zipName
if (Test-Path -LiteralPath $zipPath) { throw "Archive already exists: $zipPath" }

# Упаковываем только файлы модуля и документацию.
$files = @('module.json', 'README.md', 'CHANGELOG.md', 'LICENSE') |
    ForEach-Object { Get-Item -LiteralPath (Join-Path $moduleRoot $_) }
foreach ($directory in @('scripts', 'styles', 'templates', 'lang', 'packs')) {
    $files += Get-ChildItem -LiteralPath (Join-Path $moduleRoot $directory) -Recurse -File |
        Where-Object {
            $_.Name -notin @('LOCK', 'LOG', 'LOG.old') -and $_.FullName.Substring($moduleRoot.Length + 1) -notlike '* - ЛИШНЕЕ*'
        }
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in $files) {
        if (-not $file.FullName.StartsWith($moduleRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw "File outside module directory: $($file.FullName)"
        }
        $modulePrefix = $moduleRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
        $relative = $file.FullName.Substring($modulePrefix.Length).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, "$($manifest.id)/$relative") | Out-Null
    }
} finally { $zip.Dispose() }

# Проверяем структуру и версию до перемещения прежних архивов.
$check = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    foreach ($entry in $check.Entries) {
        if (-not $entry.FullName.StartsWith("$($manifest.id)/")) { throw 'Invalid archive root.' }
        if ($entry.FullName.Contains('/node_modules/') -or $entry.FullName -like '* - ЛИШНЕЕ*') {
            throw 'Development files included in archive.'
        }
    }
    $reader = [IO.StreamReader]::new($check.GetEntry("$($manifest.id)/module.json").Open())
    try { $packed = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    if ($packed.version -ne $manifest.version) { throw 'Archive version mismatch.' }
} finally { $check.Dispose() }

$archiveRoot = Join-Path $outputRoot 'archive'
New-Item -ItemType Directory -Path $archiveRoot -Force | Out-Null
$archiveRoot = (Resolve-Path -LiteralPath $archiveRoot).Path
if (-not $archiveRoot.StartsWith($outputRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Archive destination outside workspace.'
}
Get-ChildItem -LiteralPath $outputRoot -File -Filter '*.zip' | Where-Object {
    $_.Name -ne $zipName -and $_.Name -like "$($manifest.id)-v*.zip"
} | ForEach-Object {
    $destination = Join-Path $archiveRoot $_.Name
    if (Test-Path -LiteralPath $destination) {
        $destination = Join-Path $archiveRoot ($_.BaseName + '-' + [guid]::NewGuid().ToString('N') + '.zip')
    }
    Move-Item -LiteralPath $_.FullName -Destination $destination
}
Get-Item -LiteralPath $zipPath | Select-Object FullName, Length
