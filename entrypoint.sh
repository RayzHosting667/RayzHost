#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${ROOT_PASSWORD:-}" ]]; then
  echo "[RayzHost] ROOT_PASSWORD was not provided; refusing to start."
  exit 1
fi

echo "root:${ROOT_PASSWORD}" | chpasswd
HOSTNAME="VpsRayz-nat"
echo "$HOSTNAME" > /etc/hostname
hostname "$HOSTNAME" 2>/dev/null || true

mkdir -p /run/sshd /root/.ssh
chmod 700 /root/.ssh
ssh-keygen -A

echo "[RayzHost] SSH server starting on port 22"
exec /usr/sbin/sshd -D -e
