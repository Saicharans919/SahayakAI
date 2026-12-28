param([int]$HostPort=18431)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$rev=(git -C $root rev-parse HEAD)
if($LASTEXITCODE -or $rev -notmatch '^[a-f0-9]{40}$' -or (git -C $root status --porcelain)){throw 'Freeze exact clean source'}
$tag="sahayakai-render-auth-test:$rev"
$img=docker image inspect --format '{{.Id}}' $tag
$label=docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $tag
if($LASTEXITCODE -or $label-cne $rev -or $img-notmatch '^sha256:[a-f0-9]{64}$'){throw 'Build exact source first'}
$p='sahayak-auth-test-proof-'+$rev.Substring(0,12)
$db="$p-db";$web="$p-web";$net="$p-net";$webnet="$p-web-net"
function D { & docker @args; if($LASTEXITCODE){throw 'Scoped disposable command failed'} }
function Secret { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant() }
if(Get-NetTCPConnection -LocalPort $HostPort -State Listen -ErrorAction SilentlyContinue){throw 'Loopback port busy'}
if((D ps -aq --filter "name=^/$db$") -or (D ps -aq --filter "name=^/$web$") -or (D network ls -q --filter "name=^$net$") -or (D network ls -q --filter "name=^$webnet$")){throw 'Do not adopt existing proof resources'}
$admin=Secret;$app=Secret;$jwt=Secret;$passA=Secret;$passB=Secret;$rootPassword=Secret
D network create --internal $net |Out-Null;D network create $webnet|Out-Null
D run -d --name $db --network $net --network-alias sahayak-auth-test-proof-db --env POSTGRES_DB=sahayakai_staging --env "POSTGRES_PASSWORD=$rootPassword" pgvector/pgvector:pg16|Out-Null
for($i=0;$i -lt 45;$i++){docker exec $db pg_isready -U postgres -d sahayakai_staging *> $null;if(!$LASTEXITCODE){break};Start-Sleep 1}
if($i -eq 45){throw 'DB did not become ready'}
# Only this brand-new disposable PG cluster: template1 models Render's supported
# extension install privilege without superuser migrator or production changes.
D exec $db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d template1 -c 'CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pgcrypto;'
D exec $db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d sahayakai_staging -c 'CREATE ROLE sahayak_stage_admin LOGIN CREATEROLE CREATEDB NOSUPERUSER NOBYPASSRLS; CREATE ROLE sahayak_app NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS; ALTER DATABASE sahayakai_staging OWNER TO sahayak_stage_admin; CREATE TABLE public.untouched_anchor(id integer primary key); INSERT INTO public.untouched_anchor VALUES (123);'
@($admin,$admin)|docker exec -i -e PGOPTIONS='-c password_encryption=scram-sha-256' $db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d sahayakai_staging -c '\password sahayak_stage_admin'
if($LASTEXITCODE){throw 'Admin fixture setup failed'}
$origin="http://127.0.0.1:$HostPort"
$envList=@('RENDER_AUTH_TEST_MODE=authenticated-test-v1','RENDER_AUTH_TEST_RECORDS=true','RENDER_LOCAL_DISPOSABLE_SMOKE=true',"RENDER_EXTERNAL_URL=$origin",
 "RENDER_AUTH_TEST_SOURCE_ADMIN_URL=postgresql://sahayak_stage_admin:$admin@sahayak-auth-test-proof-db:5432/sahayakai_staging",
 "RENDER_AUTH_TEST_APP_PASSWORD=$app","RENDER_AUTH_TEST_PASSWORD_A=$passA","RENDER_AUTH_TEST_PASSWORD_B=$passB","JWT_SECRET_KEY=$jwt",
 'APP_ENV=staging','STAGING_DEMO_ENABLED=false','ASR_MODEL=mock','LLM_MODEL=mock','TTS_MODEL=mock','VLM_MODEL=mock',
 'ARENA_ALLOW_HEADER_OVERRIDE=false','REQUIRE_COOKIE_SESSION_AUTH=true','REQUIRE_EXPLICIT_AUDIENCE_GATE=true',
 'EMERGENCY_STOP_WRITES=true','EMERGENCY_STOP_EGRESS=true','REVOCATION_BARRIER_REQUIRED=true','REVOCATION_BARRIER_PATH=','PORT=10000')
$args=@('run','-d','--name',$web,'--network',$webnet,'-p',"127.0.0.1:$($HostPort):10000")
foreach($e in $envList){$args+=@('--env',$e)};$args+=$img
D @args|Out-Null;D network connect $net $web
for($i=0;$i -lt 180;$i++){
 try{$r=Invoke-WebRequest -Uri "$origin/ready" -SkipHttpErrorCheck -TimeoutSec 3;if($r.StatusCode -eq 200){break}}catch{}
 if((D inspect --format '{{.State.Status}}' $web)-eq 'exited'){D logs $web;throw 'Auth-test boot held'}
 Start-Sleep 1
}
if($i -eq 180){throw 'Ready timeout'}
# Temp proof-only credentials for independent browser test; no passwords in stdout.
$dir=Join-Path ([System.IO.Path]::GetTempPath()) $p
if(Test-Path -LiteralPath $dir){throw 'Existing proof credential directory'}
New-Item -ItemType Directory -Path $dir |Out-Null
$path=Join-Path $dir 'synthetic-accounts.json'
[IO.File]::WriteAllText($path,(@{a=$passA;b=$passB}|ConvertTo-Json -Compress))
"Frozen $rev image $img loopback $origin; disposable accounts path $path; resources $web $db $net $webnet"
