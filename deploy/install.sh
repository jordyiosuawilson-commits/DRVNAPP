#!/usr/bin/env bash
# Puts DRIVEN on a fresh Ubuntu (22.04 or 24.04) or Debian 12 server, with HTTPS.
#
# Before you run it: buy a domain and point an A record (for example app.yourdomain.com) at
# this server's IP address. Then, signed in to the server:
#
#   curl -fsSL https://raw.githubusercontent.com/jordyiosuawilson-commits/DRVNAPP/main/deploy/install.sh | sudo bash
#
# It asks for the address. To skip the question: ... | sudo DOMAIN=app.yourdomain.com bash
# Safe to run again: it keeps your data and settings and only fills in what is missing.
set -euo pipefail

REPO="${DRIVEN_REPO:-https://github.com/jordyiosuawilson-commits/DRVNAPP.git}"
BRANCH="${DRIVEN_BRANCH:-main}"
DIR="${DRIVEN_DIR:-/opt/driven}"

say()  { printf '\n\033[1;31m>\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31mStopped:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "run it with sudo (see the top of this file)."
command -v apt-get >/dev/null || die "this script is for Ubuntu or Debian."

# ---------------------------------------------------------------- the address
if [ -z "${DOMAIN:-}" ] && [ -f "$DIR/.env" ]; then
  DOMAIN="$(sed -n 's/^DOMAIN=//p' "$DIR/.env" | tail -1)"
fi
if [ -z "${DOMAIN:-}" ]; then
  [ -r /dev/tty ] || die "no address given. Run it as: ... | sudo DOMAIN=app.yourdomain.com bash"
  printf 'The address for DRIVEN (for example app.yourdomain.com): ' > /dev/tty
  read -r DOMAIN < /dev/tty
fi
DOMAIN="$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]' | sed -e 's#^https\?://##' -e 's#/.*$##' -e 's/[[:space:]]//g')"
printf '%s' "$DOMAIN" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' \
  || die "'$DOMAIN' does not look like a domain name."

# ---------------------------------------------------------------- packages
say "Installing what the server needs"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git ufw >/dev/null

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true

# ---------------------------------------------------------------- swap
# Building the app needs more memory than a 1 to 2 GB server has. Swap covers the build.
if [ "$(swapon --show --noheadings | wc -l)" = 0 ] && [ ! -f /swapfile ]; then
  say "Adding 2 GB of swap"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ---------------------------------------------------------------- firewall
say "Opening the firewall for SSH and the web (and nothing else)"
ufw allow OpenSSH >/dev/null
# SSH moved off port 22? Keep that port open too, or enabling the firewall locks you out.
for p in $(ss -Htlnp 2>/dev/null | awk '/sshd/{n=split($4,a,":"); print a[n]}' | sort -u); do
  ufw allow "$p/tcp" >/dev/null
done
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null

# ---------------------------------------------------------------- the code
if [ -d "$DIR/.git" ]; then
  say "Updating DRIVEN in $DIR"
  git -C "$DIR" pull --ff-only
else
  say "Downloading DRIVEN to $DIR"
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR"
fi
cd "$DIR"
mkdir -p data coach-auth

# ---------------------------------------------------------------- settings
# Written once. A second run keeps every value already there, so a lock stays locked.
if [ ! -f .env ]; then
  say "Writing the settings ($DIR/.env)"
  cat > .env <<EOF
# DRIVEN server settings. Change a value, then run: sudo driven restart
# Everything openGym supports is listed in .env.example and docs/SELF_HOSTING.md.

COMPOSE_FILE=docker-compose.yml:deploy/compose.yml
DOMAIN=$DOMAIN
RP_ID=$DOMAIN
ORIGIN=https://$DOMAIN
RP_NAME=DRIVEN
WEB_PORT=127.0.0.1:8080

# Your account (the first one made here) becomes the admin and the coach.
FIRST_USER_ADMIN=1
TRAINERS=on

# Paying clients only: no guest mode, and once you have your account, invite only
# (sudo driven lock sets INVITE_ONLY=1).
ALLOW_GUEST=0
INVITE_ONLY=0

# Passkeys (Face ID / fingerprint) are the main sign-in. A password as well, for clients whose
# phone or browser cannot make a passkey, and so you can reset someone who is locked out.
PASSWORD_LOGIN=1

# Caddy sets this header to the visitor's real address, so the activity log and the sign-in
# throttle see real people rather than the proxy. Keep the single quotes.
CF_CONNECTING_IP='\$http_cf_connecting_ip'
EOF
  chmod 600 .env
else
  grep -q '^DOMAIN=' .env || echo "DOMAIN=$DOMAIN" >> .env
  grep -q '^COMPOSE_FILE=' .env || echo "COMPOSE_FILE=docker-compose.yml:deploy/compose.yml" >> .env
fi

ln -sf "$DIR/deploy/driven" /usr/local/bin/driven
chmod +x "$DIR/deploy/driven" "$DIR/deploy/install.sh"

# ---------------------------------------------------------------- nightly backup
cat > /etc/cron.d/driven-backup <<EOF
# DRIVEN: copy everyone's data every night at 03:17, keep the last 14.
17 3 * * * root /usr/local/bin/driven backup >/var/log/driven-backup.log 2>&1
EOF

# ---------------------------------------------------------------- DNS check
# (|| true: under pipefail, a name that does not resolve yet would otherwise stop the script.)
ip_of_domain="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"
my_ip="$(curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)"
if [ -z "$ip_of_domain" ]; then
  say "Heads up: $DOMAIN does not resolve yet. Add an A record pointing to $my_ip."
  say "The app starts anyway and gets its certificate as soon as the record works."
elif [ "$ip_of_domain" != "$my_ip" ]; then
  say "Heads up: $DOMAIN points to $ip_of_domain, but this server is $my_ip. Fix the A record."
fi

# ---------------------------------------------------------------- start
say "Building and starting DRIVEN (the first build takes 5 to 10 minutes)"
docker compose up -d --build --remove-orphans

say "Waiting for https://$DOMAIN"
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://$DOMAIN/api/health" >/dev/null 2>&1; then
    cat <<EOF

  DRIVEN is live at https://$DOMAIN

  1. Open it on your phone, tap "Create new profile" and make YOUR account first.
     The first account is the admin (you, the coach).
  2. Then lock the door, so only people you invite can join:
       sudo driven lock
  3. In the app: Settings > Admin dashboard > your name > "Allow as free trainer".
     Then Settings > Trainer dashboard gives you codes for clients.

  Other commands: driven status | driven update | driven backup | driven logs

EOF
    exit 0
  fi
  sleep 5
done

cat <<EOF

  DRIVEN is running, but https://$DOMAIN is not answering yet.
  Usually the A record has not reached the internet yet. Check it points to $my_ip,
  wait a few minutes, then run: driven status
  (The certificate is fetched by itself as soon as the address works.)

EOF
