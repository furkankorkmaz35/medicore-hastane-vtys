# ============================================================================
# MediCore - PostgreSQL Otomatik Veritabanı Kurulum Scripti (Windows PowerShell)
# Sorumlu: Ali Polatzada (@elipoladzade-coder - 242802084) | Issue #3
# Kullanım: .\database\setup_db.ps1
# ============================================================================

param(
    [string]$DbHost = "localhost",
    [int]$DbPort = 5432,
    [string]$DbUser = "postgres",
    [string]$DbName = "medicore_db",
    [string]$Password = ""
)

$ErrorActionPreference = "Stop"

# psql.exe yolunu bul
$psql = Get-Command psql -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $psql) {
    $candidates = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    if ($candidates) {
        $psql = $candidates[0].FullName
    }
}

if (-not $psql) {
    Write-Error "psql.exe bulunamadı! Lütfen PostgreSQL kurulu olduğundan emin olun."
    exit 1
}

Write-Host "Kullanılan psql: $psql" -ForegroundColor Cyan

# Şifreyi .env veya parametre üzerinden al, yoksa güvenli biçimde sor
$envFile = Join-Path $PSScriptRoot "..\backend\.env"
if (-not $Password -and (Test-Path $envFile)) {
    $line = Get-Content $envFile | Where-Object { $_ -match '^PGPASSWORD=' } | Select-Object -First 1
    if ($line) {
        $Password = ($line -split '=', 2)[1].Trim()
    }
}

if (-not $Password) {
    $sec = Read-Host "PostgreSQL ($DbUser) şifresini girin" -AsSecureString
    $BSTR = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    $Password = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($BSTR)
}

$env:PGPASSWORD = $Password
$env:PGCLIENTENCODING = "UTF8"

Write-Host "`n[1/8] '$DbName' veritabanı kontrol ediliyor..." -ForegroundColor Yellow
$exists = & $psql -h $DbHost -p $DbPort -U $DbUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DbName';"
if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL bağlantısı kurulamadı (exit $LASTEXITCODE)."
}
if ($exists -ne "1") {
    & $psql -v ON_ERROR_STOP=1 -h $DbHost -p $DbPort -U $DbUser -d postgres -c "CREATE DATABASE $DbName WITH ENCODING 'UTF8';"
    if ($LASTEXITCODE -ne 0) { throw "Veritabanı '$DbName' oluşturulamadı." }
    Write-Host "Veritabanı '$DbName' oluşturuldu." -ForegroundColor Green
} else {
    Write-Host "Veritabanı '$DbName' zaten mevcut, şema yenilenecek." -ForegroundColor DarkGray
}

$scripts = @(
    "01_schema_and_constraints.sql",
    "02_functions_and_views.sql",
    "03_stored_procedures.sql",
    "04_roles_security_masking.sql",
    "05_seed_realistic_data.sql",
    "06_indexes_and_performance.sql",
    "08_lab_jsonb_and_auth.sql"
)

$totalSteps = $scripts.Count + 1
$i = 2
foreach ($script in $scripts) {
    $path = Join-Path $PSScriptRoot $script
    if (Test-Path $path) {
        Write-Host "[$i/$totalSteps] Çalıştırılıyor: $script ..." -ForegroundColor Yellow
        & $psql -v ON_ERROR_STOP=1 -h $DbHost -p $DbPort -U $DbUser -d $DbName -f $path
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Kurulum başarısız: $script hata verdi (exit $LASTEXITCODE)."
            exit $LASTEXITCODE
        }
    } else {
        Write-Error "Eksik SQL dosyası: $script"
        exit 1
    }
    $i++
}

Write-Host "`nKurulum başarıyla tamamlandı! 12 Tablo satır sayıları:" -ForegroundColor Green
& $psql -v ON_ERROR_STOP=1 -h $DbHost -p $DbPort -U $DbUser -d $DbName -c "
SELECT 'bolumler' AS tablo, COUNT(*) AS kayit FROM bolumler
UNION ALL SELECT 'doktorlar', COUNT(*) FROM doktorlar
UNION ALL SELECT 'hastalar', COUNT(*) FROM hastalar
UNION ALL SELECT 'randevular', COUNT(*) FROM randevular
UNION ALL SELECT 'muayeneler', COUNT(*) FROM muayeneler
UNION ALL SELECT 'ilaclar', COUNT(*) FROM ilaclar
UNION ALL SELECT 'receteler', COUNT(*) FROM receteler
UNION ALL SELECT 'recete_detaylari', COUNT(*) FROM recete_detaylari
UNION ALL SELECT 'faturalar', COUNT(*) FROM faturalar
UNION ALL SELECT 'denetim_loglari', COUNT(*) FROM denetim_loglari
UNION ALL SELECT 'tahliller', COUNT(*) FROM tahliller
UNION ALL SELECT 'kullanicilar', COUNT(*) FROM kullanicilar
ORDER BY kayit DESC;
"
