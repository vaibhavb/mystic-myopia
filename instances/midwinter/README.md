# Mystic Myopia

*All experiences are final.* A receipt and experience manager for the Mystic Myopia installation. This is the Midwinter Magick 2026 edition: a table in Buena Vista Park (Oracle, Passport, Return of Light). The box-truck edition lives in ../mystic-myopia.
A volunteer on an iPhone or iPad picks an experience and a group size (1 to 6), and one unique receipt per guest
prints on a thermal printer attached to a Raspberry Pi.

```
iPhone/iPad ──HTTPS──▶ Cloudflare Worker (+ static app) ──▶ D1 (queue, sessions) + R2 (graphics)
                                   ▲
              Raspberry Pi ──outbound HTTPS polling (2 s) + heartbeat (15 s)──┘
                   └─ USB ─▶ ESC/POS thermal printer
```

The Pi only ever makes outbound connections. No port forwarding, no tunnel, and the tablet can be on a different network.

> **Volunteer login: event PIN.** Set two Worker secrets before deploying: `EVENT_PIN` and `SESSION_SECRET` (a long random string).
> Locally they come from `.dev.vars` (git-ignored). Five wrong PINs from one IP lock it out for ten minutes. The Pi uses its own device token.

## Run it locally

```bash
make local-dev          # http://localhost:8787 : local D1 + R2, mock printer, live rebuild
```

The first request seeds the six experiences. The printer starts in **mock mode** (clearly labelled; no paper). To try
the real agent against your laptop, with no printer:

```bash
make provision-local                                   # prints a device token once
cd agent && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"
export MYSTIC_BASE_URL=http://localhost:8787 MYSTIC_DEVICE_TOKEN=mm_... MYSTIC_ADAPTER=dummy \
       MYSTIC_JOURNAL_PATH=/tmp/j.sqlite3 MYSTIC_CACHE_DIR=/tmp/cache
.venv/bin/mystic-agent run          # then switch the app's Printer screen to "Real printer"
```

## Deploy to Cloudflare

```bash
npx wrangler login      # once
make cf-prod            # creates D1 + R2 if missing, migrates, builds, deploys
make provision-prod     # prints the Pi's device token once
```

`make cf-prod` is idempotent. It writes the D1 `database_id` into `wrangler.jsonc` (an ID, not a secret). Then follow
[agent/README.md](agent/README.md) to set up the Pi and [docs/CHECKLIST.md](docs/CHECKLIST.md) on the day.

## Make targets

| Target | What it does |
| --- | --- |
| `make local-dev` | Local Worker + D1 + R2 + live frontend rebuild |
| `make cf-prod` | Deploy with wrangler |
| `make provision-local` / `provision-prod` | Create or rotate the Pi device token (also revokes the old one) |
| `make revoke-prod` | Revoke all production device tokens |
| `make test` | Unit tests (receipt layout, the magic square, seed casts) |
| `make agent-test` | Pi agent tests (journal, ack-loss, crash, redelivery) with no hardware |
| `make clean-local` | Wipe the local database |

## Where things are

| Path | What |
| --- | --- |
| `shared/` | The canonical receipt format and builder used by the preview **and** the Pi, graphics, seed content |
| `worker/` | Cloudflare Worker API (Hono) |
| `migrations/` | D1 schema |
| `src/` | React app (mobile-first) |
| `agent/` | Raspberry Pi agent, systemd unit, udev rule, installer |
| `scripts/` | Device provisioning and the `cf-prod` deploy |
| `art/` | The poster the look is taken from |
| `tests/` | Unit tests, and `device-e2e.mjs` (protocol test against a running server) |

## How receipts stay honest

* **One spec.** Text is wrapped once, on the server, for the printer profile's column count. The browser preview and the Pi
  print the same lines. Graphics are rasterised to the profile's *dot width* (not the paper width) and thresholded identically.
* **Immutable.** Each receipt stores its exact document, content hash, layout version, printer-profile snapshot and the
  asset *version*. Editing or archiving anything never changes history; a reprint is a new job pointing at the same receipt.
* **No false promises.** "Sent to printer" means the Pi pushed bytes to the printer. Most receipt printers cannot confirm
  paper came out. If the Pi dies mid-print the job becomes **Uncertain** and the host chooses *Mark Received* or *Reprint*.
  Nothing is ever auto-resent after bytes started flowing.
* **Printer vs agent.** The badge shows two lines: is the Pi reachable, and is the printer ready. If the Pi is up but cannot
  read the printer, it says *status unknown*, never *ready*.

Escher-style artwork is original and labelled **Escher-inspired**. Authentic Escher reproductions can be uploaded with
attribution and a licence/permission note; nothing from the museum site is bundled.

## Hardware you must still verify

Simulation cannot confirm print quality. See "Hardware verification" in [docs/CHECKLIST.md](docs/CHECKLIST.md): darkness and
threshold of the graphics, the true printable width in dots of *your* printer, cutter behaviour, paper-out detection, and
what the USB adapter reports.
