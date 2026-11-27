#!/usr/bin/env bash
# Installation du tunnel Cloudflare nommé pour BI3LYX.
# Le token doit être fourni dans /root/cloudflared-token (mode 600) ou en $1.
#
#   sudo bash deploy/scripts/setup-cloudflare-tunnel.sh
#   sudo bash deploy/scripts/setup-cloudflare-tunnel.sh "<TOKEN>"
#
# Le script installe le service cloudflared en mode HTTP/2 (QUIC est bloqué
# par le réseau Contabo), l'active au boot et attend l'enregistrement du tunnel.
# Il ne modifie pas le DNS : les CNAME proxied sont créés côté Cloudflare.

set -euo pipefail

TOKEN_FILE="/root/cloudflared-token"
SERVICE="cloudflared.service"
DROPIN_DIR="/etc/systemd/system/${SERVICE}.d"
DOMAIN="bi3lyx.com"

log() { printf '\n=== %s ===\n' "$*"; }
die() { printf 'ERREUR: %s\n' "$*" >&2; exit 1; }

[[ "${EUID}" -eq 0 ]] || die "à exécuter en root (sudo)"

if [[ $# -ge 1 && -n "${1}" ]]; then
  umask 077
  printf '%s\n' "${1}" > "${TOKEN_FILE}"
fi
[[ -s "${TOKEN_FILE}" ]] || die "token absent : ${TOKEN_FILE}"

TOKEN="$(tr -d '\r\n' < "${TOKEN_FILE}")"
[[ "${TOKEN}" == eyJ* ]] || echo "AVERTISSEMENT : le token ne commence pas par eyJ." >&2

log "Installation du service cloudflared"
cloudflared service install "${TOKEN}"

log "Forçage du transport HTTP/2"
mkdir -p "${DROPIN_DIR}"
UNIT_TOKEN_FILE="$(systemctl cat "${SERVICE}" | grep -oE '\-\-token-file [^ ]+' | awk '{print $2}' | head -1)"
UNIT_TOKEN_FILE="${UNIT_TOKEN_FILE:-/etc/cloudflared/token}"
cat > "${DROPIN_DIR}/10-http2.conf" <<EOF
[Service]
ExecStart=
ExecStart=/usr/bin/cloudflared --no-autoupdate --protocol http2 tunnel run --token-file ${UNIT_TOKEN_FILE}
EOF
systemctl daemon-reload
systemctl enable "${SERVICE}"
systemctl restart "${SERVICE}"

log "Attente de l'enregistrement du tunnel (max 150 s)"
REGISTERED=0
for _ in $(seq 1 150); do
  sleep 1
  if journalctl -u "${SERVICE}" --since '-5 min' -o cat 2>/dev/null | grep -q "Registered tunnel connection"; then
    REGISTERED=1
    break
  fi
done
if [[ "${REGISTERED}" -ne 1 ]]; then
  echo "Le tunnel ne s'est pas enregistré. Derniers journaux :" >&2
  journalctl -u "${SERVICE}" -n 40 -o cat >&2 || true
  exit 1
fi
echo "Tunnel enregistré."

log "État du service"
systemctl status "${SERVICE}" --no-pager -l | head -15
systemctl is-enabled "${SERVICE}"

log "Tests locaux"
for loc in en fr ar zh-CN ru fa es; do
  printf '/%s -> ' "${loc}"
  curl -s -o /dev/null -w '%{http_code}\n' -H "Host: ${DOMAIN}" "http://127.0.0.1/${loc}"
done

log "Tests publics via Cloudflare (si les CNAME sont déjà créés)"
for host in "${DOMAIN}" "www.${DOMAIN}"; do
  printf '%s -> ' "${host}"
  curl -s -o /dev/null -w '%{http_code}\n' --max-time 30 "https://${host}/fr" || true
done

log "Certificat vu par le client"
echo | openssl s_client -servername "${DOMAIN}" -connect "${DOMAIN}:443" 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates 2>/dev/null || true

echo
echo "Terminé. Le token reste dans ${TOKEN_FILE} (600) et ${UNIT_TOKEN_FILE}."
