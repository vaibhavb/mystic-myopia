# Mystic Myopia Pi agent

Polls the Worker over HTTPS, prints receipts to an ESC/POS printer, and keeps a durable SQLite journal so it can never
silently double-print. Outbound connections only.

## Install (Raspberry Pi OS)

```bash
git clone <your repo> && cd mystic-myopia/agent
sudo ./deploy/install.sh
sudoedit /etc/mystic-agent/agent.env     # MYSTIC_BASE_URL, MYSTIC_DEVICE_TOKEN, adapter
sudo systemctl start mystic-agent
journalctl -u mystic-agent -f            # expect: "mystic-agent 0.1.0 starting"
```

Get the token on your laptop with `make provision-prod`. It is shown once and stored only as a hash in D1.
To rotate or revoke, run it again (or `make revoke-prod`); the old token stops working immediately. The token lives only in
`/etc/mystic-agent/agent.env` (mode 0640) and is never logged.

## Printer adapters

| `MYSTIC_ADAPTER` | Use when | Reads paper status? |
| --- | --- | --- |
| `file` | Easiest. Linux's `usblp` exposes `/dev/usb/lp0` | No: the app shows *status unknown* |
| `usb` | You want out-of-paper detection. Set vendor/product ID (`lsusb`) | Yes (`DLE EOT 4`) if the printer answers |
| `network` | A LAN printer on port 9100. Only the Pi connects to it | Yes, if it answers |
| `dummy` | Development: writes the bytes to a file | No |

**USB permissions.** The installer adds user `mystic` to `lp` and `plugdev` and installs
`/etc/udev/rules.d/99-thermal-printer.rules`. Edit the vendor/product IDs in that file to your printer's (`lsusb` prints
`ID 0416:5011`), then `sudo udevadm control --reload-rules && sudo udevadm trigger` and replug the printer.

**Paper width / cutter** are *not* agent settings. They come from the printer profile chosen in the app's Printer screen
(58 mm = 384 dots, 32 columns, tear divider; 80 mm = 576 dots, 48 columns, auto-cut). Add your own row to `printer_profiles`
if your printer's real printable width differs.

## Try the printer with no cloud

```bash
sudo -u mystic env $(grep -v '^#' /etc/mystic-agent/agent.env | xargs) /opt/mystic-agent/venv/bin/mystic-agent selftest
```

## Wi-Fi or phone hotspot

```bash
sudo nmcli device wifi connect "MyHotspot" password "..." ifname wlan0   # autoconnects next boot
sudo nmcli connection modify "MyHotspot" connection.autoconnect-priority 10
```

The tablet can be on any other network. Only the Pi must reach the internet.

## Emergency fallback (no internet)

In the app, open the session and tap **Export Batch**; copy the `.json` to the Pi (USB stick, or scp from your laptop) and run:

```bash
mystic-agent print-batch mystic-session-12.json            # all receipts, in order
mystic-agent print-batch mystic-session-12.json --only 3   # just receipt 3
```

The local journal skips anything it already printed unless you add `--again`.

## What the agent guarantees

1. The job is journaled as *sending* **before** any byte reaches the printer.
2. If the write fails before opening the printer, the job is reported *failed-before-send* and the cloud retries it (up to 3 times).
3. If it fails part-way, or the Pi crashes/loses power mid-send, the job is reported **uncertain**. It is **never** resent automatically.
4. If the cloud cannot be reached after a successful send, the outcome stays in the journal and is re-sent until accepted. It does not reprint.
5. If the cloud hands out a job the journal already finished, the agent acknowledges it from the journal and prints nothing.
6. On startup it reconciles the journal **before** claiming new work.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `heartbeat failed` / `cloud unreachable` | Pi Wi-Fi/hotspot; `curl -I $MYSTIC_BASE_URL/api/health`. It retries with backoff on its own. |
| `cloud rejected the agent: 401` | Wrong or revoked token. Re-run `make provision-prod`, update `agent.env`, `systemctl restart mystic-agent`. |
| `cannot open /dev/usb/lp0` | Printer off/unplugged; user not in `lp`; or another process holds it. |
| `USB printer ... not found` | `lsusb` IDs vs `MYSTIC_USB_*`; udev rule; replug. |
| Prints garbage text instead of graphics | Printer lacks `GS v 0`; try another model/firmware mode. |
| Graphic cut off on the right | Profile dot width is larger than the printer's real width: add a correct profile. |
| Pixels missing in text with accents | Expected: accented/non-ASCII lines are rasterised; install `fonts-dejavu-core`. |
| `libcairo` import error | `sudo apt install libcairo2` |
| Journal backlog never drains | Cloud unreachable or token rejected; see `mystic-agent status`. |

## Networking at the event (the Pi may have no Wi-Fi)

The Pi needs *some* route to the internet, because new sessions are created in the cloud. It does **not** need the
tablet on the same network, and it needs no inbound access. Pick in this order:

1. **Phone hotspot, pre-saved (default plan).** Before the event, teach the Pi your hotspot once:
   `sudo ./deploy/add-network.sh "YourPhone" "hotspot-password" 10`. Add a second phone or the venue Wi-Fi at lower priority.
   At the event just turn the hotspot on; the Pi joins within about a minute, whenever it appears, with no one touching the Pi.
   (iPhone: keep *Settings → Personal Hotspot* open until the Pi connects; set *Maximise Compatibility* on, since the Pi's radio is 2.4 GHz.)
2. **USB tethering (most reliable).** Plug the phone into the Pi: Android *USB tethering*, or iPhone with `sudo apt install usbmuxd libimobiledevice6` and *Trust*. It appears as `usb0`/`eth1` and also charges the phone.
3. **Ethernet** to the venue router, if the truck has a drop.
4. **Travel router or cellular hotspot with a SIM**, with the SSID saved as in 1. Best if the venue Wi-Fi is bad: a dedicated device you control.

Pi behaviour with no network: the agent still starts at boot and keeps retrying (backoff up to 30 s, no crash). The app's badge
shows **Pi OFFLINE** and receipts you queue wait safely in the cloud. The moment the Pi gets any connection it claims them in order.
A job it had already downloaded finishes, and a lost acknowledgement is retried without reprinting.

Check on site: `nmcli device status`, `nmcli connection show --active`, `curl -I https://mysticmyopia.vitraag.com/api/health`.

**If there is truly no internet at all:** the cloud flow cannot create new sessions. Before the event, you can pre-export a few
batches from the Session screen (**Export Batch**) for the experiences you expect, keep them on the Pi, and print them with
`mystic-agent print-batch file.json`. Role assignments are fixed in each batch, and nothing is recorded in the app until you're back online.

## Instant push via Cloudflare Tunnel (rprint.vitraag.com)

Optional, and already set up on the truck Pi. `cloudflared` publishes the agent's tiny local server
(`127.0.0.1:8099`) at `https://rprint.vitraag.com`. **Only the Worker calls it**, with the shared secret; the browser never does.
It can only (a) wake the agent so a tap on Print is picked up immediately instead of on the next 2 s poll, and (b) report
live printer status for the Printer screen's "Check tunnel to the Pi". It has no print endpoint, and printing still goes
through the claim → journal → send path, so a lost or duplicated ping can never duplicate a receipt. If the tunnel is down,
polling carries on as before.

Setup (what was done): install `cloudflared` from Cloudflare's apt repo; `cloudflared tunnel login` (one browser click);
`cloudflared tunnel create mystic-pi`; `cloudflared tunnel route dns mystic-pi rprint.vitraag.com`;
`/etc/cloudflared/config.yml` with ingress `rprint.vitraag.com -> http://127.0.0.1:8099` and a 404 catch-all;
`sudo cloudflared service install`. Secret: the same random value in the Pi's `MYSTIC_PUSH_SECRET` and the Worker secret
`PI_PUSH_SECRET` (`wrangler secret put PI_PUSH_SECRET`); `PI_PUSH_URL` is a var in `wrangler.jsonc`.
To rotate the secret change both and `systemctl restart mystic-agent`. To remove the tunnel: `cloudflared tunnel delete mystic-pi`
and delete the `rprint` DNS record.

## Scene lights (Govee, LAN control)

The agent can set Govee lights over the local network (UDP, ports 4001/4003). In the Govee Home app, open each light →
settings → turn on **LAN Control** (not every model supports it). Say the light is at `192.168.1.50`; set
`MYSTIC_GOVEE_IPS=192.168.1.50` (comma-separate more), or leave it empty to auto-discover on every network the Pi is on.
Reserve both addresses in your router so they stay stable.

Cues arrive through the same secured tunnel (`POST /scene`). Each experience has a light color + brightness (Edit → The basics).
A new session sets that color, **Finish** on the timer returns a dim warm glow, and the host has manual controls on the session
screen (scene color, idle, off, nine colors, brightness) plus a switch to stop the lights following the session. A light that
is off, offline or slow never delays or fails a print; failures are only logged. Test without the app:
`curl -X POST -H "Authorization: Bearer $MYSTIC_PUSH_SECRET" -d '{"color":"#1fd1c6","brightness":60}' localhost:8099/scene`.
