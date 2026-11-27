#!/usr/bin/env bash
# Déploiement Nginx + HTTPS pour BI3LYX.
# À exécuter en root : sudo bash deploy/scripts/setup-production.sh
#
# Le script est idempotent :
#   - sauvegarde /etc/nginx et /etc/letsencrypt avant modification ;
#   - garde l'application Next.js en ligne pendant l'installation ;
#   - obtient (ou conserve) un certificat Let's Encrypt pour
#     bi3lyx.com et www.bi3lyx.com ;
#   - ne touche ni au DNS, ni au code métier, ni aux données.

set -euo pipefail

DOMAIN="bi3lyx.com"
WWW="www.bi3lyx.com"
APP_PORT="3001"
WEBROOT="/var/www/certbot"
SITE="/etc/nginx/sites-available/bi3lyx.conf"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="/root/backups/bi3lyx-${STAMP}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONF_SRC="${SCRIPT_DIR}/../nginx/bi3lyx.conf"

log()  { printf '\n=== %s ===\n' "$*"; }
die()  { printf 'ERREUR: %s\n' "$*" >&2; exit 1; }

[[ "${EUID}" -eq 0 ]] || die "ce script doit être exécuté en root (sudo)"
[[ -f "${CONF_SRC}" ]] || die "configuration introuvable : ${CONF_SRC}"
curl -fsS -o /dev/null --max-time 10 "http://127.0.0.1:${APP_PORT}/fr" \
  || die "l'application ne répond pas sur 127.0.0.1:${APP_PORT}"

log "Sauvegarde des configurations"
mkdir -p "${BACKUP}"
if [[ -d /etc/nginx ]]; then
  tar czf "${BACKUP}/nginx-etc.tar.gz" -C / etc/nginx
fi
if [[ -d /etc/letsencrypt ]]; then
  tar czf "${BACKUP}/letsencrypt-etc.tar.gz" -C / etc/letsencrypt
fi
if [[ -f /etc/systemd/system/bi3lyx-website.service ]]; then
  cp -a /etc/systemd/system/bi3lyx-website.service "${BACKUP}/"
fi
ss -ltnp > "${BACKUP}/listeners-before.txt" 2>/dev/null || true
echo "Sauvegarde : ${BACKUP}"

log "Installation de Nginx et Certbot"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y nginx certbot
nginx -v 2>&1 || true
certbot --version || true

log "Préparation du challenge ACME"
install -d -m 755 "${WEBROOT}"

log "Phase 1 — configuration HTTP d'amorçage"
cat > "${SITE}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} ${WWW};

    location /.well-known/acme-challenge/ {
        root ${WEBROOT};
        default_type "text/plain";
        try_files \$uri =404;
    }

    location / {
        default_type text/plain;
        return 200 "BI3LYX bootstrap\n";
    }
}
EOF
ln -sfn "${SITE}" /etc/nginx/sites-enabled/bi3lyx.conf
nginx -t
systemctl enable nginx
systemctl reload nginx

log "Vérification locale HTTP"
curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1/" || true
echo
curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1/.well-known/acme-challenge/test" \
  -o /dev/null -w 'challenge path -> %{http_code}\n' || true

log "Obtention du certificat Let's Encrypt (HTTP-01)"
if [[ -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]]; then
  echo "Certificat déjà présent — vérification de la couverture des domaines."
fi
certbot certonly --webroot -w "${WEBROOT}" \
  -d "${DOMAIN}" -d "${WWW}" \
  --expand --non-interactive --agree-tos \
  --register-unsafely-without-email \
  --deploy-hook "systemctl reload nginx"

log "Phase 2 — configuration HTTPS définitive"
install -m 644 "${CONF_SRC}" "${SITE}"
nginx -t
systemctl reload nginx

log "Renouvellement automatique"
install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
cat > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh <<'EOF'
#!/bin/sh
systemctl reload nginx
EOF
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
systemctl enable --now certbot.timer 2>/dev/null || true
systemctl list-timers certbot.timer --no-pager 2>/dev/null || true

log "Pare-feu (uniquement ajout des ports nécessaires)"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 'Nginx Full'
fi
if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state 2>/dev/null | grep -q running; then
  firewall-cmd --permanent --add-service=http --add-service=https
  firewall-cmd --reload
fi
if command -v nft >/dev/null 2>&1; then
  nft list ruleset > "${BACKUP}/nftables-after.txt" 2>/dev/null || true
fi

log "Tests HTTPS locaux"
for host in "${DOMAIN}" "${WWW}"; do
  curl -sS -o /dev/null -w "${host} -> %{http_code} %{redirect_url}\n" \
    --resolve "${host}:443:127.0.0.1" "https://${host}/fr"
done
for loc in en fr ar zh-CN ru fa es; do
  curl -sS -o /dev/null -w "/${loc} -> %{http_code}\n" \
    --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/${loc}"
done
echo "Redirection HTTP :"
curl -sS -o /dev/null -w '%{http_code} -> %{redirect_url}\n' \
  -H "Host: ${DOMAIN}" "http://127.0.0.1/fr"

log "Certificat"
echo | openssl s_client -servername "${DOMAIN}" -connect 127.0.0.1:443 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates 2>/dev/null || true
echo | openssl s_client -servername "${DOMAIN}" -connect 127.0.0.1:443 2>/dev/null \
  | openssl x509 -noout -ext subjectAltName 2>/dev/null || true

log "Test de renouvellement (dry-run)"
certbot renew --dry-run --cert-name "${DOMAIN}" || {
  echo "ATTENTION : le dry-run de renouvellement a échoué." >&2
  echo "Vérifier l'accès externe au port 80 (pare-feu Contabo / DNS)." >&2
}

log "État final"
systemctl is-active nginx
ss -ltnp | grep -E ':(80|443|'"${APP_PORT}"')\b' || true

echo
echo "Terminé. Sauvegarde : ${BACKUP}"
