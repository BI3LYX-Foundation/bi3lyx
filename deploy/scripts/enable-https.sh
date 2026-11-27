#!/usr/bin/env bash
# Finalisation HTTPS de BI3LYX — à exécuter après ouverture des ports 80/443.
# Prérequis : TCP 80 et 443 joignables depuis Internet (pare-feu Contabo).
#
#   sudo bash deploy/scripts/enable-https.sh
#
# Le script :
#   1. obtient le certificat Let's Encrypt (bi3lyx.com + www.bi3lyx.com) ;
#   2. installe la configuration HTTPS définitive ;
#   3. teste le renouvellement automatique ;
#   4. rebascule l'application sur 127.0.0.1:3001 (plus d'exposition directe) ;
#   5. vérifie les 7 locales, les redirections et les en-têtes.

set -euo pipefail

DOMAIN="bi3lyx.com"
WWW="www.bi3lyx.com"
APP_PORT="3001"
WEBROOT="/var/www/certbot"
SITE="/etc/nginx/sites-available/bi3lyx.conf"
FALLBACK_DROPIN="/etc/systemd/system/bi3lyx-website.service.d/10-public-fallback.conf"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="/root/backups/bi3lyx-${STAMP}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONF_SRC="${SCRIPT_DIR}/../nginx/bi3lyx.conf"

log() { printf '\n=== %s ===\n' "$*"; }
die() { printf 'ERREUR: %s\n' "$*" >&2; exit 1; }

[[ "${EUID}" -eq 0 ]] || die "à exécuter en root (sudo)"
[[ -f "${CONF_SRC}" ]] || die "configuration introuvable : ${CONF_SRC}"
curl -fsS -o /dev/null --max-time 10 "http://127.0.0.1:${APP_PORT}/fr" \
  || die "application indisponible sur 127.0.0.1:${APP_PORT}"

mkdir -p "${BACKUP}"
[[ -d /etc/nginx ]] && tar czf "${BACKUP}/nginx-etc.tar.gz" -C / etc/nginx
[[ -d /etc/letsencrypt ]] && tar czf "${BACKUP}/letsencrypt-etc.tar.gz" -C / etc/letsencrypt

log "Obtention du certificat Let's Encrypt"
certbot certonly --webroot -w "${WEBROOT}" \
  -d "${DOMAIN}" -d "${WWW}" \
  --expand --non-interactive --agree-tos \
  --register-unsafely-without-email \
  --deploy-hook "systemctl reload nginx"

log "Installation de la configuration HTTPS"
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
certbot renew --dry-run --cert-name "${DOMAIN}"

log "Retrait de l'accès public direct sur 3001"
if [[ -f "${FALLBACK_DROPIN}" ]]; then
  mv "${FALLBACK_DROPIN}" "${BACKUP}/10-public-fallback.conf"
  systemctl daemon-reload
  systemctl restart bi3lyx-website.service
  for _ in $(seq 1 40); do
    sleep 0.25
    curl -fsS -o /dev/null --max-time 1 "http://127.0.0.1:${APP_PORT}/fr" && break
  done
fi
ss -ltnp | grep ":${APP_PORT}" || true

log "Tests HTTPS"
for host in "${DOMAIN}" "${WWW}"; do
  curl -sS -o /dev/null -w "${host} -> %{http_code} %{redirect_url}\n" \
    --resolve "${host}:443:127.0.0.1" "https://${host}/fr"
done
for loc in en fr ar zh-CN ru fa es; do
  curl -sS -o /dev/null -w "/${loc} -> %{http_code}\n" \
    --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/${loc}"
done
echo "HTTP -> HTTPS :"
curl -sS -o /dev/null -w '%{http_code} -> %{redirect_url}\n' \
  -H "Host: ${DOMAIN}" "http://127.0.0.1/fr"
echo "Sitemap :"
curl -sS -o /tmp/bi3lyx-sitemap.xml -w '%{http_code} (%{size_download} o)\n' \
  --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/sitemap.xml"
grep -c '<loc>' /tmp/bi3lyx-sitemap.xml || true

log "Certificat"
echo | openssl s_client -servername "${DOMAIN}" -connect 127.0.0.1:443 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName 2>/dev/null || true

log "État final"
systemctl is-active nginx bi3lyx-website.service
ss -ltnp | grep -E ':(80|443|'"${APP_PORT}"')\b' || true
echo "Sauvegarde : ${BACKUP}"
