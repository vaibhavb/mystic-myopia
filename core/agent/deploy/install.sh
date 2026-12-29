#!/usr/bin/env bash
# Install the Mystic Myopia print agent on Raspberry Pi OS / Debian. Run from the agent/ folder:  sudo ./deploy/install.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo."; exit 1; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"

apt-get update
apt-get install -y python3-venv python3-pip libcairo2 libusb-1.0-0 fonts-dejavu-core

id mystic >/dev/null 2>&1 || useradd --system --home /var/lib/mystic-agent --shell /usr/sbin/nologin mystic
usermod -aG lp,plugdev mystic

python3 -m venv /opt/mystic-agent/venv
/opt/mystic-agent/venv/bin/pip install --upgrade pip
/opt/mystic-agent/venv/bin/pip install "$HERE[usb]"

install -d -m 0750 -o root -g mystic /etc/mystic-agent
if [[ ! -f /etc/mystic-agent/agent.env ]]; then
  install -m 0640 -o root -g mystic "$HERE/config.sample.env" /etc/mystic-agent/agent.env
  echo ">> Edit /etc/mystic-agent/agent.env: set MYSTIC_BASE_URL and MYSTIC_DEVICE_TOKEN."
fi

install -m 0644 "$HERE/deploy/99-thermal-printer.rules" /etc/udev/rules.d/99-thermal-printer.rules
udevadm control --reload-rules && udevadm trigger
install -m 0644 "$HERE/deploy/mystic-agent.service" /etc/systemd/system/mystic-agent.service
systemctl daemon-reload
systemctl enable mystic-agent

cat <<MSG

Installed. Next:
  1. sudoedit /etc/mystic-agent/agent.env      (URL, token, adapter)
  2. Check the printer on its own, no cloud:   sudo -u mystic env \$(grep -v '^#' /etc/mystic-agent/agent.env | xargs) /opt/mystic-agent/venv/bin/mystic-agent selftest
  3. sudo systemctl start mystic-agent && journalctl -u mystic-agent -f
MSG
