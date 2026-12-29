# Event checklist

## Before the day
- [ ] `make test && make agent-test` pass.
- [ ] `npx wrangler login`, then `make cf-prod`. Open the URL on the tablet (first load seeds the experiences).
- [ ] `make provision-prod` and put the token in `/etc/mystic-agent/agent.env` on the Pi (see `agent/README.md`).
- [ ] On the tablet: Share → **Add to Home Screen** (optional).

## On site
1. **Power** the truck, the Pi and the printer. Load paper.
2. **Network:** turn on the saved phone hotspot (or tether/ethernet). The Pi joins by itself; see "Networking at the event" in agent/README.md. The tablet can use anything.
3. **Heartbeat:** open the app → tap the printer badge. Pi agent should read *online · seen just now*.
4. Printer screen → **Real printer** (it starts in Mock).
5. **Test one text receipt:** *Test text receipt*. Check it prints and reads well.
6. **Test one graphic receipt:** pick *Escher: Tiler* → *Test this role*. Check the art is dark, sharp and fully on the paper.
7. **Magic Squares:** test *Row*; check every number is fully printed and no cell is clipped.
8. **Six-person session:** Escher → 6 people → Print 6 Receipts. Watch them come out in order, 01/06 to 06/06.
9. Tear/cut, hand out. Start the timer when the host says go.

## If something goes wrong
| Symptom | Do this |
| --- | --- |
| Badge: Pi OFFLINE | Power/Wi-Fi/hotspot on the Pi. Queued receipts wait safely in the cloud. |
| Badge: Printer status unknown | Normal with the `file` adapter (it cannot read status). Confirm with a test print. |
| A receipt says UNCERTAIN | Look at the paper. Tap **Mark Received** if it is there, else **Reprint**. |
| Internet gone | The Pi finishes what it already downloaded. New sessions need internet. Fallback: on the Session screen tap **Export Batch**, copy the file to the Pi, run `mystic-agent print-batch file.json`. |
| Wrong text on a receipt | Fix it in Edit; it affects *future* sessions only. Reprint creates the same old receipt. |

## Hardware verification (software cannot do this for you)
- [ ] **Printable width.** Many "58 mm" printers print 384 dots, some 360 or 432; "80 mm" is usually 576 (sometimes 512).
      Print the Tiler graphic: if the right edge is cut off, add a profile with the correct dots (`printer_profiles` table).
- [ ] **Darkness.** Graphics use a luminance threshold of 140. If lines look faint, raise printer density; if too heavy, lower stroke weight or the threshold.
- [ ] **Raster command support** (`GS v 0`). Almost universal; confirm the graphic prints rather than printing garbage text.
- [ ] **Drawing area.** Measure the blank box: Escher's default is 60 mm (480 dots at 8 dots/mm).
- [ ] **Cutter.** 80 mm profile sends a partial cut after each receipt. If your printer has none, use a profile with cut disabled (tear divider is printed).
- [ ] **Paper-out.** With the `usb` or `network` adapter, remove the paper and confirm the badge shows *out of paper*. The `file` adapter cannot detect this.
- [ ] **Interrupted print.** Pull the USB cable mid-receipt: the job must show **UNCERTAIN** and must not reprint by itself.
- [ ] **Reboot test.** Power-cycle the Pi mid-queue; it should resume without duplicating a printed receipt.
