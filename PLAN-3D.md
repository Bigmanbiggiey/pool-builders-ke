# SPBK: 3D pool studio, build plan

_Draft 2026-12-20, from the brainstorm of the same day. Revised the same day after feedback on the research: two sides (customer and builder), a free-form editor, depth, a material studio, saved designs and export. The cost estimator is parked for later. Revised again after the realism research: quality tiers, real water, procedural sky and photo mode (see **Realism**)._

**Context.** SPBK doesn't know about this yet. It's built to be pitched to them, and the refinements come after they say yes. So it has to be good enough that they can't let it go to a competitor. **We set the vision:** the material catalogue, the looks and the depth choices are ours. SPBK trims or adds to them in Studio after the pitch.

**Goal.** "Draw your pool" becomes a live 3D pool studio with two sides:
- **Customer side** (public designer):
  - Shape: a preset, or **their own shape** drawn in the free-form editor.
  - Size and **depth**.
  - Extras.
  - **Materials**, from a curated studio.
  - A rough garden plot.
  - Everything is seen live in 3D, and can be shared as a picture, a link or a PDF.
- **Builder side** (Studio, on the lead): the same design as **measurements**. Volumes, areas, lengths and quantities for every material, plus the builder's own files (survey PDF, site photos). The builder opens the lead and knows what to price.

It's still there to get more people to press **Send my design on WhatsApp**, and to make those messages worth more to the builder.

**Same rules as every phase:**
- **No prices, and no claims about SPBK** (years, project counts, guarantees). The estimator is parked.
- **Pitch catalogue.** Materials, looks and depth choices are our product catalogue. They're editable in Studio, and SPBK reviews them before launch.
- **Illustration label.** Every 3D view carries "Illustration · your pool is designed with you".
- **Still versions.** Every effect has one for reduced motion, low-end phones and data saver.
- **Lite phones still work.** They get the plan, the free-form editor (it's SVG), depth and materials as flat colour swatches, but no 3D.
- **Checks.** `pytest` passes, and so do `npm run lint && npm run typecheck && npm test && npm run build`.
- **Speed.** Lighthouse stays at 98 or above on every page.
- **No WebAssembly.** The CSP stays as it is, with no `'wasm-unsafe-eval'`. So no KTX2, Draco or meshopt decoders: textures are WebP, models are made in code. We revisit only if phones run out of graphics memory.
- **CC0 assets only.** Textures from Poly Haven and ambientCG. Reference repos are read to learn from; code is copied only after checking its licence.

---

## How it works

| Decision | Choice | Why |
|---|---|---|
| One design record | `Design` grows into a versioned spec, `v: 2`: shape (preset, or a list of points for a custom outline), size, depth profile, extras, materials, use (home or hotel/business) and garden plot. The designer, the 3D view, the WhatsApp message, the saved page and the Studio view all read this one record | Nothing is typed twice. The builder sees exactly what the customer built |
| Engine | **Three.js**, importing only the parts we use, in **its own chunk** loaded with `import()` after the tap on **See it in 3D** | Never loaded with the page. Expected **200–250 KB** compressed with the sky, water shaders and final pass (Three.js doesn't shrink much when you import only some parts). G1 measures the real number and sets the CI limit. No `unsafe-eval`, so the CSP doesn't change |
| Free-form editor | **SVG**, inside the island, loaded with `import()` the first time someone picks *Custom* | Light. Works on lite phones too. The 3D view follows it live |
| Geometry | `lib/pool3d/geometry.ts`, in **metres**. Presets become point lists, so presets and custom shapes share one code path: walls, sloped floor, coping and deck all come from the outline | One path to test. The size check and the builder's numbers need true scale |
| Measurements | `lib/pool3d/metrics.ts`, pure functions, with a copy in `core/pool_metrics.py` so Studio and the saved page don't need JS. A shared test fixture keeps the two in step | The builder view and the PDF are rendered on the server |
| Textures | CC0 PBR sets (ambientCG, Poly Haven): colour, normal and roughness maps as WebP, **512 px on the Phone tier, 1K on High**, served from `static/`. Each loads **only when picked**. Swatch thumbnails about 6–10 KB each | No WebAssembly decoder, so the CSP is unchanged. Weight only for what's used. SPBK's own photos replace them later |
| Lighting | **Procedural sky** (Three.js Sky) turned into scene lighting in the browser (PMREM). The sun's position drives the time of day, with an equatorial sun path | Nothing to download, unlike a 4K HDRI of tens of MB, and the time-of-day slider comes free |
| Quality | **Three tiers**, Lite, Phone and High, picked on open (see **Realism**) | One build that looks its best on a desktop and stays smooth on a mid-range phone |
| Who gets 3D | Phones with WebGL that don't get the `lite` class | Low-end phones never download it |
| Battery | Render only on change or while the water moves. Stop off screen or when the tab is hidden. Pixel ratio capped at 2 | Mid-range Android phones arriving from TikTok |

**Size budget, checked in CI:**
- 3D chunk: limit set in G1 from the measured size (expected 200–250 KB compressed).
- Free-form editor chunk under **25 KB**.
- Island start-up JS grows by no more than **5 KB**.
- Each texture under **80 KB** at 512 px and **250 KB** at 1K.

---

## Realism

Water is most of what makes it look real, so most of the effort goes there. In order of value per day of work: tone mapping and sky lighting, then water (refraction, absorption, caustics), then materials, shadows and the final pass.

| | **Lite** (as now) | **Phone** (default) | **High** (desktop, fast phones) |
|---|---|---|---|
| 3D | none, plan only | yes | yes |
| Sky and lighting | — | procedural sky, time of day, ACES or AgX tone mapping | same |
| Water | — | **screen-space refraction** (floor and walls drawn offscreen, bent by the ripples; works for any outline), **Beer–Lambert absorption** (the deep end darkens because light travels further), a **looping caustics texture** projected on floor and walls, ripples worked out in the shader, **tap the water to ripple** (up to 4 rings) | adds **planar reflection** with Fresnel, and **true caustics** from the water surface |
| Materials | flat swatches | 512 px PBR | 1K PBR, clearcoat on the waterline and steps |
| Shadows | — | one 1024 map fitted to the pool, or soft blobs | one 2048 map |
| Final pass | — | tone mapping, plus one pass with vignette and grain | adds bloom (sun glints) and SSAO |
| Pixel ratio | — | capped at 1.5 | capped at 2 |

**How the tier is picked.** It starts from the graphics chip's name (`WEBGL_debug_renderer_info` where the browser allows it), then times the first 60 frames. Frames slower than 20 ms drop one tier, and it never climbs back while the view is open, so the picture doesn't flicker.

**Photo mode.** Share picture and Save as PDF render **one frame at High quality**, even on a phone, with a bigger shadow map and full textures. A phone can afford one slow frame, and the shared picture is the advert.

**Not doing (parked):**
- Ray-traced water (it only works for box-shaped pools).
- The GPU wave simulation (some phones can't render to the number formats it needs).
- Transmission and iridescence (an extra render pass, and barely visible underwater).
- 4K textures and HDRIs.

---

## G1. Foundation (about 1 day)

| Change | Files | Test |
|---|---|---|
| Outline in metres for the 4 presets **as point lists** (freeform as a sampled curve), with step, jacuzzi, lamp and deck positions. Pure functions | `lib/pool3d/geometry.ts` | Vitest: an 8 × 4 rectangle is 8 × 4 units; L-arm is 42 % of the length; every shape stays inside its length × width |
| Plan / 3D switch with `aria-pressed`, only when `supports3D()` says yes | `PoolDesigner.tsx`, `lib/pool3d/support.ts` | Vitest: hidden with `lite` or without WebGL |
| `Pool3D` loaded with `import()` on first tap; "Loading 3D…" while it loads, then a quiet fallback note if it fails | `islands/pool3d/Pool3D.tsx`, `lib/pool3d/scene.ts` | Playwright: no 3D chunk before the tap |
| Basic scene from any outline: walls, water, floor, ground, sky | `scene.ts` | Playwright at 390 px: shape, size or extra changes the canvas (pixel diff) |
| **Measure the chunk:** Three.js core, Sky, the controls we use. Set the CI size limit from the real number | `vite.config.ts`, CI | CI fails above the limit |
| Canvas has `aria-hidden`; the figure keeps `describePlan()` as its description | `PoolDesigner.tsx` | Vitest |

## G2. Size check (1–1½ days)

| Change | Files | Test |
|---|---|---|
| 1.7 m person at the near corner; caption "Figure is 1.7 m tall" | `lib/pool3d/props.ts` | Vitest: 1.7 units tall |
| Loungers on the deck only when there's room | `props.ts` | Vitest: none below 1.5 m of free deck |
| Metres on the walls as HTML labels that follow the view (custom shapes: the longest edges and the overall size) | `Pool3D.tsx` | Playwright: labels stay inside the figure |
| Camera buttons: *Corner*, *Top*, *Eye level*, and **Side cut** (a cut-away down the length that shows the depth profile) | `scene.ts` | Playwright: a 25 × 12 m pool fits in every view |
| A sideways drag turns the pool; an up-and-down drag scrolls the page (`touch-action: pan-y`). Turning eases to a stop (damping), and the camera can't go below the ground or into a wall | `Pool3D.tsx` | Playwright on a phone viewport |
| **Stand here** spots, the phone version of walking around: *At the steps* (or *At the shallow end*), *On the lounger* (seated, only when there are loungers), *Far side*. Each glides the camera there at 1.6 m eye height. *From the house* comes with the garden plot (H), which says where the house is | `scene.ts`, `props.ts` | Vitest: spots match the pool; browser check that each spot moves the camera |

## G3. Realism and wow (4–5 days)

| Change | Files | Test |
|---|---|---|
| **Quality tiers:** pick a tier on open, time the first 60 frames, drop a tier when slow, never climb back | `lib/pool3d/quality.ts` | Vitest: tier choice from chip names and frame times; never climbs back |
| **Sky and light:** procedural sky to scene lighting (PMREM), a sun direction light, ACES or AgX tone mapping | `lib/pool3d/sky.ts` | Visual check; Playwright: no network request for lighting |
| **Time of day:** a slider (morning, noon, golden hour, night) that moves the sun with an equatorial path. Night turns on the pool and deck lights in the chosen light colour. Replaces the Day / Dusk switch; Lights picks night | `sky.ts`, `scene.ts` | Playwright: the canvas gets darker towards night |
| **Water shader:** screen-space refraction, Beer–Lambert absorption (finish colour and real depth), shader waves with two scrolling ripple maps, caustics on the floor and walls. *Built:* refraction, absorption and the Fresnel sky reflection come from Three.js transmission (MeshPhysicalMaterial); the ripple map and the caustics are made in code, so there is no texture to download | `lib/pool3d/water.ts` | Phone tier at 4× CPU throttle: frames below 20 ms; a 1.0 → 2.4 m pool is darker at the deep end |
| **Tap the water to ripple:** up to 4 expanding rings in the shader | `water.ts`, `Pool3D.tsx` | Vitest: ring lifetime; a tap that is part of a drag makes no ripple |
| **Shadows and final pass:** one shadow map fitted to the pool (blobs on the lowest setting); vignette and grain; bloom on High only. *Built:* vignette and grain are a CSS overlay (no GPU cost). *Bloom removed in H:* it spread the bright sky over the whole frame in the side cut and eye-level views | `scene.ts`, `lib/pool3d/bloom.ts`, `Pool3D.tsx` | Visual check per tier |
| **Photo mode:** one frame at High quality for Share picture and Save as PDF, on any tier | `lib/pool3d/snapshot.ts` | Playwright: the snapshot is 1080 px wide and the view returns to its own tier afterwards |
| Live changes: walls slide, extras rise into place, about 400 ms; they jump under reduced motion. Changing a material crossfades it on the pool | `scene.ts` | Vitest on the tween helper |
| Infinity edge with catch basin; jacuzzi with bubbles; steps; deck | `geometry.ts`, `props.ts` | Vitest |
| Reduced motion: still water (one frozen caustics frame), no ripples, no camera glides | `Pool3D.tsx` | Playwright with reduced motion: one frame drawn |

## H. Spec: depth, use and garden plot (about 2 days)

| Change | Files | Test |
|---|---|---|
| **Depth**, three choices plus steppers (0.1 m steps, 0.6–3.0 m): *Same depth* (starts at 1.2 m), *Shallow to deep* (starts at 1.0 → 1.8 m, slope down the length), *Deep end* (starts at 1.2 → 2.4 m, with the drop near the far end). Side cut shows it live | `designer.ts`, `PoolDesigner.tsx`, `geometry.ts` | Vitest: deep ≥ shallow; limits hold; the floor follows the profile |
| **Live readout** under the figure: water volume in litres and m³, and surface area in m². Computed, never estimated | `metrics.ts`, `PoolDesigner.tsx` | Vitest: an 8 × 4 × 1.2 m flat pool is 38,400 L |
| **Home / Hotel or business** toggle: changes the default size and depth, and the WhatsApp message's first line | `designer.ts`, `messages.ts` | Vitest |
| **Garden plot** (optional): plot size, drag the pool onto it, drop in *house*, *wall*, *tree*, *gate*, and set a north arrow so the sun falls the right way in 3D. Labelled as a sketch. *Built:* its own chunk (2.7 KB), loaded when opened; adds a *From the house* spot; in the share link (`g=`) | `islands/GardenPlot.tsx`, `lib/garden.ts`, `scene.ts` | Vitest: the pool and items stay on the plot, gates on its edge |
| The WhatsApp message gains depth, volume, use and materials | `messages.ts` | Vitest: the message stays under 1,000 characters |

## I. Free-form editor (3–4 days)

For tech-savvy clients. *Custom ✎* is a fifth shape. It starts from the shape that is currently showing, so "an L-shape, but with a curved end" takes ten seconds.

| Change | Files | Test |
|---|---|---|
| Top-down editor at true scale with a 1 m grid. **Drag corners** (44 px touch handles). **Tap +** at the middle of an edge to add a corner. Select a corner to **delete it** or **round it** (radius slider; rounding is a proper curve in 3D) | `islands/designer/ShapeEditor.tsx`, `lib/pool3d/outline.ts` | Playwright: drag, add, delete and round on a phone viewport |
| Edge lengths shown live in metres. **Tap a length to type an exact value**, for people who arrive with measurements | `ShapeEditor.tsx` | Vitest: typing 6.5 sets that edge to 6.5 m |
| Snap to 0.25 m (can be turned off), **undo / redo**, *Reset to preset* | `outline.ts` | Vitest: history stack |
| **Rules:** 3–16 corners, edges at least 0.5 m, fits inside 25 × 12 m, **never crosses itself** (a move that would cross is refused with a small shake). Steps and jacuzzi are dragged onto an edge and snap to it | `outline.ts` | Vitest: self-crossing refused; area and bounds limits |
| **Keyboard:** Tab moves between corners, arrows move 0.1 m, Delete removes a corner. Corners are listed for screen readers ("Corner 3, 6.0 m from the left, 2.5 m from the top") | `ShapeEditor.tsx` | Vitest; axe check |
| Coping and deck from the custom outline: polygon offset (mitred, rounded on sharp corners), with tests on concave shapes | `geometry.ts` | Vitest: deck never overlaps the pool on L-shapes and U-shapes |
| The message says "Custom shape, about 46 m², fits in 10 × 6 m". The shape travels in the share link, compactly encoded in the URL, until phase K gives it a saved link | `messages.ts`, `core/designer.py` | Vitest + pytest: encode/decode round trip |

*Built (I):*
- **Files.** The editor is `islands/ShapeEditor.tsx` with `lib/outline.ts`: 8.6 KB, its own chunk, with a CI limit of 25 KB.
- **Lazy shape code.** The shape code, `lib/custom.ts` (rounding, rules, link format), also loads only when needed: when *Draw your own shape* is picked, or before the designer mounts when a link has `shape=custom`. That keeps the designer at 10.1 KB.
- **Light geometry module.** The outline and depth functions moved to `lib/shape.ts`, so the rest of the 3D geometry stays out of the designer.
- **Share link.** `c=0,0;9,0r1.5;9,6;…;s7` lists the corners, a radius after `r`, and the steps side after `s`.
- **Server.** `core/custom_shape.py` reads `c=` with the same rules and rounding. Both test suites check the same volumes: 50,300 L for a U-shape and 52,600 L for a rounded L-shape with a deep end.
- **Steps.** They sit on any side, turned to lie along it: drag the steps marker onto a side, or use the arrow keys.
- **Differences from the plan:**
  - The jacuzzi isn't dragged: it stays beside the shallow corner, outside the pool.
  - The deck stays a rectangle round the shape's box (a patio), not an offset of the outline. It can never overlap the pool, and it holds up on U-shapes.
  - The phone checks were done by hand in Playwright at 390 px; there's no Playwright suite in CI yet (still parked until the CI Chromium download is approved).

## J. Material studio (3–4 days)

This should be the most beautiful part of the site.

**How it feels:**
- **Pick a look first.** Six curated looks are applied in one tap, with a slow camera move to show them off.
- **Then fine-tune.** One row per layer, with large swatch cards that snap as you scroll sideways.
- **The camera follows.** Picking a waterline tile or coping stone swoops the camera to the edge for a close-up, then eases back.
- **Compare.** **A / B** flips between the last two looks.

| Layer | Pitch catalogue (ours, editable in Studio) |
|---|---|
| Interior finish *(sets the water colour)* | Classic white plaster · Ocean quartz · Grey quartz · Midnight pebble · Sand pebble · Aqua glass mosaic · Full porcelain tile |
| Waterline tile | None · Blue glass mosaic · Turquoise glass mosaic · Stone-look porcelain · Matte black |
| Coping | Coral stone · Charcoal granite · Travertine-look porcelain · Bullnose concrete · Timber-look porcelain |
| Deck | Coral stone · Cabro paving · Stamped concrete · Porcelain tile · Timber / composite · Lawn edge |
| Light colour *(with Lights)* | Warm white · Cool white · Ocean blue · Colour-changing |

| Look | Finish / waterline / coping / deck / light | Water |
|---|---|---|
| **Diani** | White plaster · turquoise mosaic · coral stone · coral stone · warm | bright aqua |
| **Lamu** | Sand pebble · blue mosaic · coral stone · coral stone · warm | soft green-aqua |
| **Naivasha Dusk** | Midnight pebble · matte black · charcoal granite · timber · warm | deep, mirror-dark |
| **Karen Garden** | Grey quartz · stone-look · travertine-look · lawn edge · cool | cool blue-green |
| **Westlands Modern** | Full porcelain · matte black · charcoal granite · porcelain · cool | crisp blue |
| **Mara Lodge** | Ocean quartz · stone-look · timber-look · timber · warm | rich blue |

| Change | Files | Test |
|---|---|---|
| Catalogue model: layer, name, one-line description, thumbnail, texture (colour + normal map), water tint, order, active. Pitch catalogue loaded by a data migration; Editors manage it in Studio | `designer/models.py`, `studio/` | pytest: only active items are served; Editors and Owners can manage it, logged-out users can't |
| Catalogue sent with the page as JSON (no extra request); textures are fetched only when picked | `core/views.py`, `PoolDesigner.tsx` | Playwright: no texture is requested before it's picked |
| Look cards, swatch rows, selected state (ring and tick), A / B, close-up camera | `islands/designer/MaterialStudio.tsx`, `scene.ts` | Playwright: picking Diani changes four layers and the water colour |
| 3D materials: **PBR** (colour, normal and roughness maps) on the finish, waterline band, coping and deck. *Built:* the colour and normal maps are painted in code from each option's colour and pattern (seeded, nothing to download), until SPBK adds real texture photos; a 12-texture cache keeps graphics memory under the Phone limit. Clearcoat for the wet look on the waterline and steps, on the High tier only. Water colour from the finish and the depth, through absorption | `lib/pool3d/materials.ts` | Visual check per tier at 390 and 1280 px; texture memory on the Phone tier under 40 MB |
| Plan and lite phones: the plan fills with the swatch colours, so the picker still means something without 3D | `PoolDesigner.tsx` | Vitest |
| Alt text and names on every swatch; the picker is a proper radio group | `MaterialStudio.tsx` | axe check |

## K. Saved designs, share and export (2–3 days, includes the old G4)

| Change | Files | Test |
|---|---|---|
| **Save:** `PoolDesign` model (short unguessable code, spec JSON, picture, created, optional link to the lead). `POST /api/designs/` with CSRF, rate limit and the lead-origin check. No personal data in a design | `designer/models.py`, `designer/api.py` | pytest: limits, bad spec refused, picture re-encoded with Pillow and size-capped |
| **Design page `/d/<code>/`**, rendered on the server: the 3D picture, plan with metres, spec table (shape, size, depth, volume, materials, extras), *Open in designer*, WhatsApp button. `noindex` | `designer/views.py`, template | pytest |
| **Download PDF:** print styles on that page, and the button calls `window.print()`. A clean A4 spec sheet with the SPBK wordmark and no added JS library | template CSS | Manual print check in Chrome and Android |
| **Link preview:** the design picture is the page's `og:image`, so the link shows the pool when pasted into WhatsApp | template | Link-preview debugger on staging |
| **Share picture** (from G4): 1080 px picture **from photo mode**, with wordmark, size chip and phone number, via `navigator.share({ files })`; it downloads where file sharing isn't supported | `lib/pool3d/snapshot.ts` | Vitest: fallback path |
| WhatsApp message carries the design link; the lead is linked to the design | `messages.ts`, `leads/` | pytest |
| Plausible events: `3D opened`, `3D view`, `Look picked`, `Custom shape`, `Design saved`, `PDF`, `3D picture shared`; the `WhatsApp` event gets `view` | `lib/leads.ts` | Vitest: one event per action |

*Built (K):*
- **Codes made in the browser.** WhatsApp and the share sheet must open straight from the tap, so the browser makes the 12-character code (`lib/designCode.ts`). The message shows `My design: …/d/<code>/` live, and the design is saved under that code when WhatsApp, Share or Save as PDF is tapped. A changed design gets a new code.
- **Saving.** WhatsApp saves with a beacon (no picture). Share and PDF save with the 3D picture when the 3D view is showing.
- **Server.** The app is `designs` (not `designer/`: `core/designer.py` already reads links). It stores the canonical link query, checked by `parse_design`, and refuses a code that already holds another design. The origin check is new: Origin or Referer must name this host.
- **The page waits.** A page opened before its save lands shows "Saving your design…" for up to 6 one-second tries, then 404s. Unknown codes are 404.
- **Lead link.** Leads carry `design_code` rather than a key, because the lead and the design arrive side by side. Studio's lead page has *Open their saved design*.
- **Size.** The share row (Share, Save as PDF, Share a 3D picture) is its own chunk, `islands/DesignShare.tsx`, fetched after mount. The designer stays at 10.3 KB.
- **Server message.** It now includes the material lines, the garden line and the design link.
- **Not yet:** link-preview checks on staging (WhatsApp's own preview fetch) and print checks on a real Android phone.

## L. Builder view in Studio (2–3 days)

On the lead page, for Owners (leads stay Owner-only, as in `PLAN-ADMIN.md`).

| Change | Files | Test |
|---|---|---|
| **Design panel:** the customer's 3D view (viewer mode, same component), plan with metres, side cut with depths | `studio/templates/`, `Pool3D.tsx` (viewer mode) | Playwright |
| **Measurements:** water volume, surface, floor and wall area, area to finish, waterline length, coping length, **digging volume** (with the builder's extra-dig margin), deck area, steps and extras, **suggested pump flow** (volume ÷ the builder's turnover hours) | `core/pool_metrics.py` | pytest: the shared fixture matches the JS numbers |
| **Quantities per material:** "Midnight pebble · 58.4 m²", "Coral stone coping · 26.0 m" and so on | `core/pool_metrics.py` | pytest |
| **Builder settings:** extra-dig margin, turnover hours, deck width. Owner only. No defaults are shown to customers | `studio/` | pytest |
| **Files on the lead:** the builder uploads a survey PDF and site photos. Private storage, type and size checks, no geo-mapping | `leads/models.py`, `studio/` | pytest: wrong type refused; only Owners can open files |
| **Copy spec as text** and **Print job sheet** | `studio/` | pytest |

*Built (L):*
- **The panel.** It sits on the lead page when the lead's message links a saved design (`design_code`, from K).
  - **What it shows:** the customer's picture, *Look round it in 3D* (the same `Pool3D`, loaded on tap through the designer's chunk via `PoolViewer`), the plan, and the side cut (depth ×2).
- **Measurements** come from `core/pool_metrics.builder_metrics`, checked by hand in `tests/test_builder.py`:
  - water, surface, floor (following the slope), walls, area to finish, waterline, coping (none along an infinity edge);
  - deck (the builder's width, or the 1.5 m drawn in 3D), steps, lights;
  - **digging** and **pump flow**, only once the Owner sets an extra-dig margin and turnover hours.
- **Builder settings** (`studio.BuilderSettings`) start empty, with no defaults, per the rule. *Copy spec as text* and the job sheet (an A4 page that prints on open) use the same figures.
- **Files.** Survey PDFs (checked by content) and photos (re-saved as WebP, location data removed) go in `PRIVATE_ROOT`, outside `/media/`. They're served only by an Owner-only view, with `nosniff`, `no-store`, and PDFs as downloads.
- **Size.** The designer stays one chunk (10.4 KB): `PoolViewer` imports only types and borrows the designer chunk's exports, so `designer.ts` isn't split into shared chunks.
- **Staging:** set `PRIVATE_ROOT` to a folder the web server doesn't serve, and back it up with the database.

## P. Pitch prep (½–1 day)

- Staging deploy with a short demo link.
- `seed_demo_designs`, a management command for staging only. It makes three or four clearly marked demo leads with designs, so the builder view has something to show. It refuses to run when `DEBUG` is off and there's no `--staging` flag.
- A 2-minute walkthrough: a TikTok visitor draws, picks a look and sends; then SPBK opens the lead and sees the numbers.
- A real mid-range Android phone and the TikTok in-app browser, end to end.

*Built (P):* `designs/management/commands/seed_demo_designs.py` (four leads marked DEMO three ways, refreshable, `--delete` removes only them, refuses with DEBUG off unless `--staging`; `tests/test_demo.py`) and `PITCH.md` (the timed 2-minute script, the staging steps, the phone checklist). Staging and the real-phone run are yours: they need the VPS and a phone.

---

## Order

G1 → G2 → G3 → **J** (the look is what sells the pitch) → H → I → K → L → P.
Each phase is one PR into `main`, from its own branch (`feature/pool-3d-g1` and so on).

## How we'll know it works

Two weeks after launch, in Plausible:
- **Main measure:** WhatsApp sends from the designer per visit, before and after.
- **Health checks:**
  - share of visitors who open 3D, pick a look, or draw a custom shape;
  - sends with and without 3D;
  - saved designs, PDFs and shared pictures.

## Checks before each PR

- Lighthouse on `/` and `/design/` unchanged (nothing heavy loads in the audit).
- Zero CSP violations with the production policy across 3D, the editor, the material studio, saving and sharing.
- Playwright at 390 and 1280 px: every preset × size × depth profile × extras, plus three custom shapes (L, U, curved), with no labels off the edge.
- Real mid-range Android phone and the TikTok in-app browser, on staging. Check which tier each picks, and that it holds without overheating for 2 minutes.

## Parked

- **Cost estimator:** builder rates in Studio, then a draft quote in the builder view; a customer range only if SPBK wants it. After the pitch.
- **See it in your garden (AR)** with Android Scene Viewer or WebXR: needs a glTF export, and doesn't work in TikTok's in-app browser or on iPhones.
- **Your garden photo as the backdrop:** the pool placed into the customer's own photo. A cheaper alternative to AR that works everywhere.
- **Underwater dive** (Snell's window, light rays, bubbles): spectacular but doesn't help anyone send a quote request. Desktop-only "Dive in" at most.
- **Sound** (lapping water, birds): optional toggle, off by default.
- **KTX2 textures and `'wasm-unsafe-eval'`:** only if phones run out of graphics memory.
- **Furniture models and trees** beyond the simple shapes made in code.
- **Bloom:** only worth bringing back with the sky kept out of it (a separate render layer).
- **High-tier extras not built in G3:** planar reflection of the deck and person (the sky reflects already), true caustics from the water surface, and SSAO. Worth it only if the High tier looks flat next to a real photo.
- **Diving board, waterfalls, swim-up bar, sound:** later feature library.
- **Collaborative edits** (builder returns a revised design to the customer): after L proves useful.

## Effort

| Phase | Days |
|---|---|
| G1–G3 | 6½–7½ |
| H | 2 |
| I | 3–4 |
| J | 3–4 |
| K | 2–3 |
| L | 2–3 |
| P | ½–1 |
| **Total** | **about 19–24½ working days (4–5 weeks)** |
