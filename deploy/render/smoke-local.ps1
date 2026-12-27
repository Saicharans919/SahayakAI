param([switch]$Keep,[int]$HostPort=18430)
$ErrorActionPreference='Stop'
# Run only the frozen local commit, not a similarly named image from a previous integration.
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$revision=(git -C $root rev-parse HEAD)
if($LASTEXITCODE -or $revision -notmatch '^[a-f0-9]{40}$'){throw 'Expected a Git checkout'}
$dirty=(git -C $root status --porcelain)
if($LASTEXITCODE -or $dirty){throw 'Freeze a clean staging commit before testing the image'}
$imageTag="sahayakai-render-stage:$revision"
$label=docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $imageTag
if($LASTEXITCODE -or $label -cne $revision){throw 'Build this exact revision with its OCI source label before smoke testing'}
$image=docker image inspect --format '{{.Id}}' $imageTag
if($LASTEXITCODE -or $image -notmatch '^sha256:[a-f0-9]{64}$'){throw 'No exact staging image found'}
$prefix='sahayak-render-proof-'+$revision.Substring(0,12)
$network="$prefix-net";$webNetwork="$prefix-web-net";$db="$prefix-db";$web="$prefix-web"
$dbAlias='sahayak-render-proof-db' # only visible inside this isolated test network
$complete=$false;$createdNet=$false;$createdWebNet=$false;$createdDb=$false;$createdWeb=$false
function D { & docker @args; if($LASTEXITCODE -ne 0){throw 'Disposable Docker command failed'} }
function Secret { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant() }
if($HostPort -lt 1024 -or $HostPort -gt 65535){throw 'Choose a nonreserved loopback port'}
if((docker ps -aq --filter "name=^/$db$") -or (docker ps -aq --filter "name=^/$web$") -or (docker network ls -q --filter "name=^$network$") -or (docker network ls -q --filter "name=^$webNetwork$")){throw 'Proof resources already exist; do not adopt or change them'}
if(Get-NetTCPConnection -LocalPort $HostPort -State Listen -ErrorAction SilentlyContinue){throw 'Proof port already in use'}
try {
  $rootPassword=Secret; $adminPassword=Secret; $appPassword=Secret; $jwt=Secret
  D network create --internal $network | Out-Null;$createdNet=$true
  # Docker Desktop does not publish host ports on an internal-only network.
  # The web container has a second bridge for loopback HTTP; only DB uses the internal network.
  D network create $webNetwork | Out-Null;$createdWebNet=$true
  D run -d --name $db --network $network --network-alias $dbAlias --env POSTGRES_DB=sahayakai_staging --env "POSTGRES_PASSWORD=$rootPassword" pgvector/pgvector:pg16 | Out-Null;$createdDb=$true
  $ready=$false;for($i=0;$i -lt 45;$i++){docker exec $db pg_isready -U postgres -d sahayakai_staging *> $null;if(!$LASTEXITCODE){$ready=$true;break};Start-Sleep -Seconds 1}
  if(!$ready){throw 'Disposable database did not start'}
  # Managed Render permits its database owner to enable supported extensions. Ordinary
  # local PostgreSQL may require superuser to install vector. Do this only in the newly
  # created disposable container, then run actual migrations as a non-superuser owner.
  $sql="CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE ROLE sahayak_stage_admin LOGIN CREATEROLE NOSUPERUSER NOBYPASSRLS NOCREATEDB; ALTER DATABASE sahayakai_staging OWNER TO sahayak_stage_admin;"
  $sql | docker exec -i $db psql -v ON_ERROR_STOP=1 -U postgres -d sahayakai_staging | Out-Null
  if($LASTEXITCODE){throw 'Disposable DB initialization failed'}
  # psql's password command uses libpq's SCRAM verifier for role DDL. Do not put the disposable migrator password in SQL.
  @($adminPassword,$adminPassword) | docker exec -i -e PGOPTIONS='-c password_encryption=scram-sha-256' $db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d sahayakai_staging -c '\password sahayak_stage_admin'
  if($LASTEXITCODE){throw 'Disposable migrator credential initialization failed'}
  $origin="http://127.0.0.1:$HostPort"
  $envList=@('RENDER_STAGING_MODE=fictional-read-only-v1','RENDER_LOCAL_DISPOSABLE_SMOKE=true',"RENDER_EXTERNAL_URL=$origin",
    "RENDER_STAGING_ADMIN_URL=postgresql://sahayak_stage_admin:$adminPassword@$($dbAlias):5432/sahayakai_staging",
    "RENDER_STAGING_APP_PASSWORD=$appPassword","JWT_SECRET_KEY=$jwt",'APP_ENV=staging','STAGING_DEMO_ENABLED=false',
    'ASR_MODEL=mock','LLM_MODEL=mock','TTS_MODEL=mock','VLM_MODEL=mock','ARENA_ALLOW_HEADER_OVERRIDE=false',
    'REQUIRE_COOKIE_SESSION_AUTH=true','REQUIRE_EXPLICIT_AUDIENCE_GATE=true','EMERGENCY_STOP_WRITES=true','EMERGENCY_STOP_EGRESS=true',
    'REVOCATION_BARRIER_REQUIRED=true','REVOCATION_BARRIER_PATH=','PORT=10000')
  $arguments=@('run','-d','--name',$web,'--network',$webNetwork,'-p',"127.0.0.1:$($HostPort):10000")
  foreach($item in $envList){$arguments+=@('--env',$item)}
  $arguments+=$image
  D @arguments | Out-Null;$createdWeb=$true
  D network connect $network $web
  $ready=$false;for($i=0;$i -lt 180;$i++){
    try {$r=Invoke-WebRequest -Uri "$origin/ready" -SkipHttpErrorCheck -TimeoutSec 3;if($r.StatusCode -eq 200){$ready=$true;break}}catch{}
    $status=docker inspect --format '{{.State.Status}}' $web
    if($status -eq 'exited'){docker logs $web;throw 'Staging startup held'}
    Start-Sleep -Seconds 1
  }
  if(!$ready){throw 'Staging readiness timeout'}
  $results=@()
  foreach($path in @('/','/sw.js','/manifest.webmanifest','/v1/config/bootstrap','/health','/ready')){
    $r=Invoke-WebRequest -Uri "$origin$path" -SkipHttpErrorCheck -TimeoutSec 10
    if($r.StatusCode -ne 200){throw "Expected 200: $path"}
    if($r.Headers['X-Robots-Tag'] -notmatch 'noindex'){throw "Missing noindex: $path"}
    if($path -eq '/health'){$h=$r.Content|ConvertFrom-Json;if($h.status -ne 'degraded' -or !$h.emergency_stop_writes -or !$h.emergency_stop_egress -or !$h.cookie_only_auth -or $h.revocation_barrier_active){throw 'Unexpected real account health assertion'}}
    if($path -eq '/ready'){$h=$r.Content|ConvertFrom-Json;if($h.mode -ne 'fictional-read-only-v1' -or $h.account_actions -ne $false){throw 'Wrong readiness scope'}}
    $results+=[pscustomobject]@{path=$path;method='GET';status=$r.StatusCode}
  }
  foreach($path in @('/v1/auth/register','/v1/auth/login','/v1/ops/transactions','/v1/compiler/tts','/health','/')){
    $r=Invoke-WebRequest -Uri "$origin$path" -Method Post -ContentType 'application/json' -Body '{}' -SkipHttpErrorCheck -TimeoutSec 10
    if($r.StatusCode -ne 403){throw "Mutation not denied: $path"}
    $results+=[pscustomobject]@{path=$path;method='POST';status=$r.StatusCode}
  }
  foreach($path in @('/qa','/docs','/openapi.json','/v1/auth/me','/v1/ops/transactions')){
    $r=Invoke-WebRequest -Uri "$origin$path" -SkipHttpErrorCheck -TimeoutSec 10
    if($r.StatusCode -ne 404){throw "Unexpected route exposure: $path"}
    $results+=[pscustomobject]@{path=$path;method='GET';status=$r.StatusCode}
  }
  $complete=$true
  $results|ConvertTo-Json
  if($Keep){Write-Output "Frozen $revision, image $image, local URL $origin; disposable resources: $web, $db, $network, $webNetwork. Remove only these after review."}
} finally {
  if(!$Keep -or !$complete){
    if($createdWeb){docker rm -f $web|Out-Null}
    if($createdDb){docker rm -f --volumes $db|Out-Null}
    if($createdNet){docker network rm $network|Out-Null}
    if($createdWebNet){docker network rm $webNetwork|Out-Null}
  }
}
