# Mystic Myopia

Receipt-printing party experiences. A group steps up, picks an experience, and each guest gets a receipt with a role and a short mission, printed on the spot by a Raspberry Pi. A Cloudflare Worker (Hono, D1, R2) plus a React/Vite app runs the table.

One repo, several **instances**. Each instance is the shared `core/` with the files in `instances/<name>/` laid on top.

| Instance | What it was | Differs from the other in |
|---|---|---|
| `truck` | The box-truck installation | Groups of 4 to 6, Govee scene lights, no login, the original six experiences |
| `midwinter` | A table at the Midwinter Magick Festival, Dec 2026 | Groups of 1 to 6, PIN login, panchang Oracle, Magic Squares, Ministry of Maybe, GreenFairy poems (public domain), projector health check for [projmap](https://github.com/vaibhavb/projmap) |

## Use it

```sh
make test INSTANCE=truck            # or: make typecheck / build / local-dev / cf-prod
make local-dev INSTANCE=midwinter   # copy instances/midwinter/dev.vars.example to .dev.vars first
make check-all                      # typecheck + tests for every instance
```

`make <target> INSTANCE=<name>` first builds `build/<name>/` (core + overlay, git-ignored) and then runs the target from `core/Makefile` there. `make help INSTANCE=truck` lists the targets. Edit `core/` or `instances/<name>/`, never `build/`.

Each instance has its own `wrangler.jsonc` (Worker name, D1 database, R2 bucket, domain). `make cf-prod` creates the D1 database and R2 bucket named there if they are missing, so set your own names and domain first. The `database_id` is a placeholder that the script fills in.

## Thank-you pages

Both retired sites now serve a static thank-you page (`thanks/`). `node scripts/thanks.mjs <midwinter|truck>` builds `build/thanks-<id>/`; add `--deploy` to publish it over the Worker of the same name. To run an instance again, `make cf-prod INSTANCE=<name>` recreates its D1 database and R2 bucket and deploys the app over the page.

## Layout

- `core/` files that are identical in every instance: the Worker, the React app shell, the Pi agent, migrations, scripts.
- `instances/<name>/` files that differ: seed content, a few screens and Worker routes, `wrangler.jsonc`, branding, and the instance README.
- `scripts/instance.mjs` builds one instance.

## Adding an instance

Copy the closest `instances/<name>/`, change `wrangler.jsonc`, seed and branding, and run `make check-all`.

## Not in the repo

Secrets: the Pi device token (`agent/prod-device.env`), `.dev.vars`, and Worker secrets such as `EVENT_PIN` and `SESSION_SECRET`. All are git-ignored.

## Status

The shared code is deduplicated. Group sizes, login, Lights versus the projector check and the seed are still separate files per instance, not runtime flags. Folding them into flags is the next step.

## License

MIT. See `LICENSE`. The fonts in `core/public/fonts` (Rye, Special Elite) keep their own open licenses.
