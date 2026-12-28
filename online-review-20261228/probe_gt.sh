#!/usr/bin/env bash
# GreenTune online read-only forensics probe
# - Only GET (public pages/assets/api; bodies retained in /tmp for analysis) and HEAD (sensitive files).
# - Never prints/saves sensitive file bodies; HEAD only.
set -u

OUT=/tmp/gt_evidence
mkdir -p "$OUT/bodies"
RUN="$OUT/run_$(date -u +%Y%m%dT%H%M%SZ).log"
echo "$RUN" > "$OUT/LATEST_RUN"

METRICS_FMT=$'\n__CURL_METRICS__ http=%{http_code} remote=%{remote_ip}:%{remote_port} dns_s=%{time_namelookup} conn_s=%{time_connect} tls_s=%{time_appconnect} ttfb_s=%{time_starttransfer} total_s=%{time_total} req_bytes=%{size_request} down_bytes=%{size_download} redirects=%{num_redirects} ssl_verify=%{ssl_verify_result} content_type=%{content_type}\n'

{
  echo "GreenTune read-only probe"
  echo "RUN_START_UTC=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "host=$(hostname) curl=$(curl --version | head -1)"
  echo "egress HTTPS_PROXY=${HTTPS_PROXY:-<unset>} (curl honors env proxy)"
  echo
  echo "== DNS resolution via sandbox resolver =="
  for h in greentune.sealoshzh.site biu-king.github.io; do
    echo "-- $h"
    getent ahostsv4 "$h" || echo "getent failed for $h"
  done
} | tee "$RUN"

# req METHOD URL TAG ROUND [PREVIEW_BYTES]
req() {
  local method="$1" url="$2" tag="$3" round="$4" preview="${5:-700}"
  local hdr="$OUT/bodies/r${round}_${tag}.headers"
  local body="$OUT/bodies/r${round}_${tag}.body"
  local ts
  ts=$(date -u +%Y-%m-%dT%H:%M:%SZ)

  echo "==================================================================" | tee -a "$RUN"
  echo "[${ts}] R${round} ${method} ${url} tag=${tag}" | tee -a "$RUN"

  if [ "$method" = "HEAD" ]; then
    curl -sS --max-time 30 -I -D "$hdr" -o /dev/null -w "$METRICS_FMT" "$url" 2>>"$RUN" | tee -a "$RUN"
    echo "--- response headers ---" >> "$RUN"
    cat "$hdr" >> "$RUN"
  else
    curl -sS --max-time 30 -D "$hdr" -o "$body" -w "$METRICS_FMT" "$url" 2>>"$RUN" | tee -a "$RUN"
    echo "--- response headers ---" >> "$RUN"
    cat "$hdr" >> "$RUN"
    local n
    n=$(wc -c < "$body" 2>/dev/null || echo 0)
    echo "--- body saved bytes=${n}; preview first ${preview} bytes (control chars stripped) ---" >> "$RUN"
    head -c "$preview" "$body" | tr -d '\000' >> "$RUN"
    echo "" >> "$RUN"
  fi
}

SEALOS="https://greentune.sealoshzh.site"
PAGES="https://biu-king.github.io/greentune"

for round in 1 2 3; do
  echo "################## ROUND $round START $(date -u +%Y-%m-%dT%H:%M:%SZ) ##################" | tee -a "$RUN"

  # ---- Sealos (Java all-in-one, nginx ingress -> svc:80 -> 9090) ----
  req GET  "$SEALOS/"                                              sealos_home   "$round" 900
  req HEAD "$SEALOS/assets/css/style.css?v=20261228c"             sealos_css    "$round"
  req HEAD "$SEALOS/assets/js/app.js?v=20261228c"                 sealos_js     "$round"
  req GET  "$SEALOS/api/home"                                      sealos_api    "$round" 900
  req HEAD "$SEALOS/research/gqh.cookie"                           sealos_cookie "$round"
  req HEAD "$SEALOS/server/data/greentune.mv.db"                   sealos_h2db   "$round"

  # ---- GitHub Pages (project page under /greentune/, whole-repo artifact) ----
  req GET  "$PAGES/"                                               pages_home    "$round" 900
  req HEAD "$PAGES/assets/css/style.css?v=20261228c"              pages_css     "$round"
  req HEAD "$PAGES/assets/js/app.js?v=20261228c"                  pages_js      "$round"
  req GET  "$PAGES/api/home"                                       pages_api     "$round" 900
  req HEAD "$PAGES/research/gqh.cookie"                            pages_cookie  "$round"
  req HEAD "$PAGES/server/data/greentune.mv.db"                    pages_h2db    "$round"

  echo "################## ROUND $round END $(date -u +%Y-%m-%dT%H:%M:%SZ) ##################" | tee -a "$RUN"
  [ "$round" != "3" ] && sleep 2
done

echo "RUN_END_UTC=$(date -u +%Y-%m-%dT%H:%M:%SZ)" | tee -a "$RUN"
echo "LOG=$RUN"
