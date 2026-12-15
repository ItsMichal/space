#!/usr/bin/env bash
# One-time setup for aincrad.michal.ai, run on the owner's machine:
#   1. CI token can manage D1, then the deploy runs from GitHub Actions
#   2. Cloudflare Access application (dashboard, guided)
#   3. Worker secrets (typed into wrangler's own prompts, never echoed or logged)
#   4. Checks that the site is closed to everyone else
# Safe to re-run: every step can be skipped.
set -uo pipefail
cd "$(dirname "$0")/.."

HOST=aincrad.michal.ai
REPO=ItsMichal/space
b=$'\e[1m'; d=$'\e[2m'; g=$'\e[32m'; r=$'\e[31m'; y=$'\e[33m'; n=$'\e[0m'
say() { printf '\n%s==> %s%s\n' "$b" "$1" "$n"; }
ok() { printf '%s  ok%s %s\n' "$g" "$n" "$1"; }
bad() { printf '%s  !!%s %s\n' "$r" "$n" "$1"; }
ask() { local a; read -r -p "  $1 [y/N] " a; [[ "$a" =~ ^[Yy] ]]; }
pause() { read -r -p "  $1 (press Enter) " _; }
openurl() { open "$1" 2>/dev/null || printf '  open: %s\n' "$1"; }

say "Checking tools"
node -v >/dev/null 2>&1 || { bad "Node does not start (often a Homebrew ICU upgrade). Fix it with: brew upgrade node   then re-run this script"; exit 1; }
command -v gh >/dev/null || { bad "gh is not installed (brew install gh)"; exit 1; }
gh auth status >/dev/null 2>&1 || gh auth login || exit 1
ok "GitHub CLI signed in"
ACCOUNT_ID=$(gh variable get CLOUDFLARE_ACCOUNT_ID -R "$REPO" 2>/dev/null || true)
[ -n "$ACCOUNT_ID" ] && export CLOUDFLARE_ACCOUNT_ID="$ACCOUNT_ID" && ok "Cloudflare account from the repo variable"
if ! npx -y wrangler whoami 2>/dev/null | grep -qi "associated with the email"; then
  echo "  wrangler needs a Cloudflare login (opens the browser)."
  npx -y wrangler login || exit 1
fi
ok "wrangler signed in"

# 1. Deploy ---------------------------------------------------------------------------------------------------------
deployed() { [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "https://$HOST/")" != "000" ]; }
say "Step 1 of 4: deploy the Worker"
if deployed && ! ask "The Worker is already deployed. Deploy again anyway?"; then
  ok "already deployed"
else
  cat <<EOF
  The repo's CLOUDFLARE_API_TOKEN cannot create D1 databases yet. In the page that opens:
    ${b}Edit${n} the token GitHub Actions uses  ->  ${b}Add more${n} permission  ->  ${b}Account / D1 / Edit${n}  ->  ${b}Continue to summary${n}  ->  ${b}Update token${n}
    (Free. The token value does not change, so nothing to copy.)
EOF
  openurl "https://dash.cloudflare.com/profile/api-tokens"
  while true; do
    pause "When the token has D1 Edit,"
    before=$(gh run list -R "$REPO" --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')
    gh workflow run deploy.yml -R "$REPO" --ref main -f app=aincrad || exit 1
    echo "  started; waiting for the run to appear..."
    run=""
    for _ in $(seq 1 30); do
      sleep 4
      run=$(gh run list -R "$REPO" --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')
      [ "$run" != "$before" ] && break
    done
    echo "  watching https://github.com/$REPO/actions/runs/$run (about 3 minutes)"
    gh run watch "$run" -R "$REPO" --interval 15 >/dev/null 2>&1
    step=$(gh run view "$run" -R "$REPO" --json jobs --jq '.jobs[]|select(.name=="deploy-aincrad")|.steps[]|select(.name=="Build and deploy")|.conclusion')
    if [ "$step" = "success" ]; then ok "Worker deployed"; break; fi
    bad "deploy failed. The error:"
    gh run view "$run" -R "$REPO" --log-failed 2>/dev/null | grep -E "ERROR|error|Authentication|code:" | sed 's/^.*Z /    /' | head -8
    ask "Fix it and try again?" || exit 1
  done
fi

# 2. Access -----------------------------------------------------------------------------------------------------------
say "Step 2 of 4: Cloudflare Access (only your email gets in)"
cat <<EOF
  In the Zero Trust dashboard that opens:
    a. First time only: choose a team name and the ${b}Free${n} plan (\$0, up to 50 users; it may ask for a card).
    b. ${b}Access controls -> Applications -> Add an application -> Self-hosted${n}
         Name: Aincrad      Public hostname: subdomain ${b}aincrad${n}, domain ${b}michal.ai${n}, path empty
         Policy: Action ${b}Allow${n}, Include ${b}Emails${n} = your email
         Login methods: ${b}One-time PIN${n} (Google too if you like)  ->  Save
    c. Open the app again and copy the ${b}Application Audience (AUD) Tag${n}.
    d. Your team domain is under ${b}Settings -> Team name and domain${n} (something.cloudflareaccess.com).
EOF
openurl "https://one.dash.cloudflare.com/"
pause "When the application is saved,"

# 3. Secrets ----------------------------------------------------------------------------------------------------------
say "Step 3 of 4: Worker secrets (stay on this machine and in Cloudflare)"
have=$(npx -y wrangler secret list --name aincrad 2>/dev/null || echo "[]")
put() { # name value
  printf '%s' "$2" | npx -y wrangler secret put "$1" --name aincrad >/dev/null 2>&1 && ok "$1 set" || bad "$1 failed"
}
setp() { # name prompt [default] [hidden]
  local name=$1 prompt=$2 def=${3:-} hidden=${4:-} v
  if grep -q "\"$name\"" <<<"$have" && ! ask "$name is already set. Replace it?"; then ok "$name kept"; return; fi
  if [ -n "$hidden" ]; then read -r -s -p "  $prompt: " v; echo; else read -r -p "  $prompt${def:+ [$def]}: " v; fi
  v=${v:-$def}
  [ -n "$v" ] && put "$name" "$v" || bad "$name skipped (empty)"
}
setp OWNER_EMAIL "Email allowed in" "$(git config user.email 2>/dev/null)"
setp ACCESS_TEAM_DOMAIN "Team domain (e.g. myteam.cloudflareaccess.com)"
setp ACCESS_AUD "Application Audience (AUD) tag"
echo "  ${d}Anthropic key: create one at https://console.anthropic.com/settings/keys if you need it. Input is hidden.${n}"
setp ANTHROPIC_API_KEY "Anthropic API key" "" hidden

# 4. Verify -----------------------------------------------------------------------------------------------------------
say "Step 4 of 4: checking the site is closed to everyone else"
sleep 3
for path in / /api/settings /api/export; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$HOST$path")
  loc=$(curl -s -o /dev/null -w '%{redirect_url}' --max-time 20 "https://$HOST$path")
  case "$code" in
    302|303) [[ "$loc" == *cloudflareaccess.com* ]] && ok "$path -> Access login" || bad "$path redirects to $loc" ;;
    403) printf '%s  ~~%s %s -> 403 from the Worker (closed, but Access is not in front yet: check step 2)\n' "$y" "$n" "$path" ;;
    000) bad "$path did not answer yet (new custom domains can take a few minutes; re-run this script)" ;;
    *) bad "$path answered HTTP $code" ;;
  esac
done
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Cf-Access-Jwt-Assertion: forged.token.here' "https://$HOST/api/settings")
[[ "$code" =~ ^(302|303|403)$ ]] && ok "forged token refused ($code)" || bad "forged token got HTTP $code"
sub=$(npx -y wrangler whoami 2>/dev/null | grep -oE '[a-z0-9-]+\.workers\.dev' | head -1)
if [ -n "$sub" ]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "https://aincrad.$sub/")
  [ "$code" = "200" ] && bad "workers.dev URL answers 200" || ok "workers.dev URL is off ($code)"
else
  ok "workers.dev is disabled in wrangler.jsonc (workers_dev: false)"
fi

say "Done"
echo "  Sign in at https://$HOST with your email's one-time code, then tell Claude \"aincrad is set up\""
echo "  so it can run one real AI call per training mode. Add the Anduril lead under Pipeline."
openurl "https://$HOST"
