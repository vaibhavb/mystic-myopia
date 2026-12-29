#!/usr/bin/env bash
# Teach the Pi a Wi-Fi network BEFORE the event so it joins by itself when it powers up there.
#   sudo ./deploy/add-network.sh "SSID" "password" [priority]
# Higher priority wins when several known networks are in range (default 0). Run it once per network:
# home, the venue, your phone hotspot, a friend's hotspot.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo."; exit 1; }
SSID="${1:?SSID}"; PASS="${2:?password}"; PRIO="${3:-0}"
nmcli connection delete "$SSID" >/dev/null 2>&1 || true
nmcli connection add type wifi ifname wlan0 con-name "$SSID" ssid "$SSID" \
  wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PASS" \
  connection.autoconnect yes connection.autoconnect-priority "$PRIO" \
  connection.autoconnect-retries 0
# A hotspot can be off when the Pi boots and on a minute later: keep scanning forever.
nmcli connection modify "$SSID" 802-11-wireless.hidden no || true
echo "Saved '$SSID' (priority $PRIO). Known networks:"; nmcli -f NAME,AUTOCONNECT-PRIORITY connection show | grep -i wifi -n || nmcli connection show
