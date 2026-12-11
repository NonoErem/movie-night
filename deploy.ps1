<#
  Puts Movie Night online on Cloud Run. Run it again to publish a new version.
  Settings come from api/.env. Add -UpdateToken after changing the TMDB token.
#>
param([switch]$UpdateToken)

$region = 'europe-west9'
$service = 'movie-night'
$secret = 'tmdb-token'
Set-Location $PSScriptRoot

$gcloud = (Get-Command gcloud.cmd -ErrorAction SilentlyContinue).Source
if (-not $gcloud) { $gcloud = "$env:LOCALAPPDATA\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd" }

# Runs gcloud and stops the script if it fails.
function Invoke-Gcloud {
  & $gcloud @args
  if ($LASTEXITCODE -ne 0) { throw "gcloud failed: $($args -join ' ')" }
}

$settings = @{}
foreach ($line in Get-Content 'api\.env' -Encoding UTF8) {
  if ($line -match '^\s*([A-Z_]+)\s*=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"') }
}
foreach ($name in 'GOOGLE_CLOUD_PROJECT', 'FIREBASE_API_KEY', 'ALLOWED_EMAILS', 'TMDB_READ_TOKEN') {
  if (-not $settings[$name]) { throw "Set $name in api\.env first." }
}
$project = $settings.GOOGLE_CLOUD_PROJECT
$account = "$service@$project.iam.gserviceaccount.com"

Write-Host 'Turning on the Google services...'
Invoke-Gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com aiplatform.googleapis.com firestore.googleapis.com identitytoolkit.googleapis.com --project $project

# The app runs as its own account, which can do nothing but what it needs.
if (-not (& $gcloud iam service-accounts list --project $project --filter "email=$account" --format 'value(email)')) {
  Invoke-Gcloud iam service-accounts create $service --display-name 'Movie Night' --project $project
  Start-Sleep -Seconds 15
}
# Sign-in sessions need one permission, which no small built-in role has on its own.
$sessionRole = "projects/$project/roles/movieNightSessions"
if (-not (& $gcloud iam roles list --project $project --filter "name=$sessionRole" --format 'value(name)')) {
  Invoke-Gcloud iam roles create movieNightSessions --project $project --title 'Movie Night sessions' `
    --description 'Turns a Google sign-in into a session cookie' --permissions firebaseauth.users.createSession --stage GA --quiet | Out-Null
}
foreach ($role in 'roles/datastore.user', 'roles/aiplatform.user', $sessionRole) {
  Invoke-Gcloud projects add-iam-policy-binding $project --member "serviceAccount:$account" --role $role --condition None --quiet | Out-Null
}

# Cloud Build needs permission to build the app from this folder.
$number = Invoke-Gcloud projects describe $project --format 'value(projectNumber)'
Invoke-Gcloud projects add-iam-policy-binding $project --member "serviceAccount:$number-compute@developer.gserviceaccount.com" --role roles/run.builder --condition None --quiet | Out-Null

$exists = & $gcloud secrets list --project $project --filter "name~/$secret`$" --format 'value(name)'
if (-not $exists) {
  Invoke-Gcloud secrets create $secret --project $project
}
if (-not $exists -or $UpdateToken) {
  $file = New-TemporaryFile
  try {
    [IO.File]::WriteAllText($file.FullName, $settings.TMDB_READ_TOKEN)
    Invoke-Gcloud secrets versions add $secret --data-file $file.FullName --project $project
  } finally { Remove-Item $file.FullName -Force }
}
Invoke-Gcloud secrets add-iam-policy-binding $secret --member "serviceAccount:$account" --role roles/secretmanager.secretAccessor --project $project | Out-Null

# Phone browsers need sign-in to happen on the app's own address, known once the service exists.
$current = & $gcloud run services list --project $project --region $region --filter "metadata.name=$service" --format 'value(status.url)'
$authDomain = if ($current) { ([Uri]$current).Host } else { '' }

Write-Host 'Building and publishing (a few minutes)...'
$variables = New-TemporaryFile
try {
  $yaml = foreach ($pair in @{
      STORAGE = 'firestore'
      GOOGLE_CLOUD_PROJECT = $project
      FIREBASE_API_KEY = $settings.FIREBASE_API_KEY
      ALLOWED_EMAILS = $settings.ALLOWED_EMAILS
      INVITE_CODE = $settings.INVITE_CODE
      GEMINI_MODEL = $settings.GEMINI_MODEL
      AUTH_DOMAIN = $authDomain
    }.GetEnumerator()) { "$($pair.Key): '$($pair.Value)'" }
  [IO.File]::WriteAllLines($variables.FullName, [string[]]$yaml)

  # One instance at most: the vote lives in memory, and it limits the cost.
  # The long timeout keeps the live vote stream open.
  Invoke-Gcloud run deploy $service --source . --project $project --region $region `
    --service-account $account --allow-unauthenticated --max-instances 1 --timeout 3600 --memory 512Mi `
    --env-vars-file $variables.FullName --set-secrets "TMDB_READ_TOKEN=${secret}:latest" --quiet
} finally { Remove-Item $variables.FullName -Force }

$url = Invoke-Gcloud run services describe $service --project $project --region $region --format 'value(status.url)'
Write-Host "`nOnline at $url"
if ($settings.INVITE_CODE) {
  Write-Host "Invite link (share only with people you want in): $url/#invite=$($settings.INVITE_CODE)"
}
$hostName = ([Uri]$url).Host
Write-Host @"

Sign-in needs this host registered in two places (once):
 1. Firebase > Authentication > Settings > Authorized domains: $hostName
 2. Google Cloud > APIs & Services > Credentials > the web client > Authorized redirect URIs:
    https://$hostName/__/auth/handler
"@
if (-not $authDomain) { Write-Host 'This was the first deployment: after those two steps, run this script again.' }
