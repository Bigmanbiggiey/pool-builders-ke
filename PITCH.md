# SPBK pitch: the 3D pool studio

_Phase P of `PLAN-3D.md`. For the meeting with SPBK, who haven't seen any of this yet. Everything shown is
our product vision: the catalogue, looks and depths are ours, and SPBK edits them in Studio. No prices
and no claims about SPBK anywhere: the estimator is parked until they're on board._

## The 2-minute walkthrough

Use a phone for the first half: that's how their customers arrive (TikTok, mid-range Android).

**1. A TikTok visitor designs a pool (about 70 seconds)**

| Time | Do | Say |
|---|---|---|
| 0:00 | Open the demo link, `/design/`. | "Someone taps the link in your TikTok bio and lands here." |
| 0:08 | Tap **3D**. Drag sideways to turn it. Tap the water. | "Their pool, live, at true scale. The 1.7 m figure shows the size." |
| 0:20 | **Who is it for?** Hotel or business. | "A hotel gets a bigger pool with a deep end to start from." |
| 0:28 | Pick the **Diani** look, then change the coping on its own. | "Your finishes, shown on their pool. You choose what's in this catalogue." |
| 0:40 | **Draw your own shape ✎**. Drag a corner, round it. | "Tech-savvy clients draw the exact shape. The 3D follows." |
| 0:52 | Slide **Time of day** to night. | "With lights, they see it at night too." |
| 1:00 | Type a site, tap **Send my design on WhatsApp**. | "It arrives in your WhatsApp with every detail and a link to the design." |

**2. SPBK opens the lead (about 50 seconds)**

| Time | Do | Say |
|---|---|---|
| 1:10 | Studio → **Leads** → the demo lead from Kiambu. | "Every request is logged here, with where it came from." |
| 1:18 | **Look round it in 3D**, then the plan and the side cut. | "You see exactly what they designed." |
| 1:28 | **Measurements**: water, area to finish, waterline, coping, digging, pump flow. | "The numbers you need to price it, worked out from their drawing. Your own dig margin and pump turnover go in Builder settings." |
| 1:40 | **Quantities by material**, **Copy spec as text**, **Print job sheet**. | "Finish by the square metre, coping by the metre. Print it for the site visit." |
| 1:50 | **Your files on this lead**: upload a survey PDF. | "Your survey and site photos stay with the lead, private to you." |
| 2:00 | Back to the phone: **Share this design**. | "And every design is a link your customers share for you." |

**If they ask:**
- _"Can we change the materials?"_ Yes: Studio → More → Materials. Add, rename or hide finishes, tiles, coping, decks and looks. Nothing is fixed.
- _"Does it give prices?"_ Not yet, on purpose. A cost estimator built on *their* rates is the next step once they're in.
- _"Old phones?"_ Lite phones get the plan, the free-form editor and flat colour swatches; 3D only loads where the phone can run it.

## Before the meeting

**Staging** (needs the VPS and a domain from you; see `PLAN.md` for hosting):
1. Deploy the `main` branch with DEBUG off. Set `PRIVATE_ROOT` to a folder the web server doesn't serve, and make sure the web server serves `/media/` (design pictures).
2. `python manage.py migrate`, then `python manage.py seed_demo_designs --staging`. It makes four leads marked DEMO, each with a saved design:
   - a home family pool, Diani look;
   - a hotel infinity pool, Mara Lodge look;
   - a custom shape with a garden sketch, Lamu look;
   - a freeform plunge pool with a jacuzzi, Naivasha Dusk look.
3. Make an Owner account for the demo (with 2-step login), and set Builder settings (dig margin, turnover hours) in Studio, so digging and pump flow show. Use figures you can explain if asked.
4. Short demo link: a redirect such as `/demo` → `/design/?utm_source=pitch`, or a link shortener.
5. After the pitch: `python manage.py seed_demo_designs --staging --delete` removes the demo leads and designs, and nothing else.

**Phone checks** (a real mid-range Android, and inside the TikTok app's browser):
- [ ] 3D opens, and turning it is smooth. Note which quality tier it picks (shown as `data-tier` on the canvas).
- [ ] Two minutes of turning and time-of-day changes without the phone getting hot.
- [ ] Drawing a custom shape with a finger: dragging corners, the + buttons, typing a side length.
- [ ] *Send my design on WhatsApp* opens WhatsApp with the message and the design link.
- [ ] *Share this design* and *Share a 3D picture* open the share sheet. Pasting the link into a WhatsApp chat shows the pool picture as its preview.
- [ ] *Save as PDF* opens the sheet and the print dialog.
- [ ] Studio on the phone: the lead's builder view, uploading a photo from the camera, and the job sheet.
