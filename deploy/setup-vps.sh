#!/usr/bin/env bash
# One-time server setup for ProceduralGems. Run it as root on the VPS:
#
#   bash setup-vps.sh
#
# It is safe to run again: existing folders, keys and the .env file are kept.
#
# Layout:
#   /home/ProceduralGems            root:deploy 750  (deploy can read, not write)
#   /home/ProceduralGems/.env       root:deploy 640  (only root can edit it, the API reads it)
#   /home/ProceduralGems/web        deploy      755  (static site, served by pm2 on 5050)
#   /home/ProceduralGems/api        deploy      755  (API, pm2 on 5051, SQLite in api/storage)
set -euo pipefail

APP_ROOT=/home/ProceduralGems
DEPLOY_USER=deploy
ENV_FILE="$APP_ROOT/.env"
SITE_PORT=5050
API_PORT=5051
SITE_ORIGIN=https://gems.zyfod.dev
# Public half of the key GitHub Actions uses to log in as $DEPLOY_USER.
DEPLOY_PUBKEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICgipLTa54ODr/zd11JxawBkf3A+6260FBGpEOWQBq7S github-actions-procedural-gems'

[ "$(id -u)" -eq 0 ] || { echo "Run this as root."; exit 1; }
id "$DEPLOY_USER" > /dev/null

echo "== folders"
install -d -o root -g "$DEPLOY_USER" -m 750 "$APP_ROOT"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 755 "$APP_ROOT/web" "$APP_ROOT/api"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 750 "$APP_ROOT/api/storage"

echo "== deploy key"
ssh_dir="/home/$DEPLOY_USER/.ssh"
keys="$ssh_dir/authorized_keys"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 700 "$ssh_dir"
touch "$keys"
if grep -qF "$DEPLOY_PUBKEY" "$keys"; then
  echo "already authorized"
else
  cp -a "$keys" "$keys.before-procedural-gems-$(date +%Y%m%d%H%M%S)"
  printf '%s\n' "$DEPLOY_PUBKEY" >> "$keys"
  echo "added"
fi
chown "$DEPLOY_USER:$DEPLOY_USER" "$keys"
chmod 600 "$keys"

echo "== tools"
missing=()
for tool in rsync curl openssl; do command -v "$tool" > /dev/null || missing+=("$tool"); done
if [ "${#missing[@]}" -gt 0 ]; then
  apt-get update -qq && apt-get install -y -qq "${missing[@]}"
fi
su - "$DEPLOY_USER" -c 'echo "node $(node -v), pm2 $(pm2 -v)"'

echo "== firewall"
# Pangolin's Traefik runs in Docker and reaches the apps through the bridge gateway (172.18.0.1).
bridge=$(ip -o -4 addr show | awk '$4 ~ /^172\.18\.0\.1\// {print $2; exit}')
if command -v ufw > /dev/null && ufw status | grep -q "Status: active" && [ -n "$bridge" ]; then
  for port in "$SITE_PORT" "$API_PORT"; do
    ufw allow in on "$bridge" from 172.18.0.0/16 to 172.18.0.1 port "$port" proto tcp comment 'Traefik to ProceduralGems' > /dev/null
  done
  echo "ports $SITE_PORT and $API_PORT open to Traefik on $bridge"
else
  echo "ufw inactive or no 172.18.0.1 bridge, nothing to do"
fi

echo "== $ENV_FILE"
if [ -f "$ENV_FILE" ]; then
  echo "exists, kept as is"
else
  while true; do
    read -rsp "Admin password for the site (12+ characters, no single quote): " pw; echo
    read -rsp "Same password again: " pw2; echo
    if [ "$pw" != "$pw2" ]; then echo "The two passwords differ."; continue; fi
    if [ "${#pw}" -lt 12 ]; then echo "Too short."; continue; fi
    case "$pw" in *"'"*) echo "No single quote please."; continue ;; esac
    break
  done
  secret() { openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48; }
  umask 077
  cat > "$ENV_FILE" <<EOF
# ProceduralGems API, production. Owned by root: edit with sudo, then restart:
#   sudo -u $DEPLOY_USER pm2 restart procedural-gems-api --update-env
NODE_ENV=production
API_HOST=0.0.0.0
API_PORT=$API_PORT
LOG_LEVEL=info
TRUST_PROXY=true
DB_PATH=$APP_ROOT/api/storage/gems.db
FRONTEND_ORIGINS=$SITE_ORIGIN
ADMIN_PASSWORD='$pw'
SESSION_SECRET=$(secret)
SESSION_TTL_HOURS=12
COOKIE_SECURE=true
RELEASE_TOKEN=
PRIVACY_HASH_SECRET=$(secret)
NPM_PACKAGE=procedural-gems
EVENT_RETENTION_DAYS=400
EOF
  unset pw pw2
  echo "written"
fi
chown "root:$DEPLOY_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"

echo
ls -la "$APP_ROOT"
echo
echo "Server ready. Site port $SITE_PORT, API port $API_PORT."
