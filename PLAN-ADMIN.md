# SPBK admin ("Studio"): build plan, fully responsive

Written 2026-12-18. Companion to [PLAN.md](PLAN.md) (public site). Same stack: Django + React-TS islands + Postgres.

**Status 2026-12-18:** phases 1–5 built (see README.md). Remaining: phone testing on real devices (Playwright at 360 px), accessibility pass, sending service + SPBK email, handover.

**Decided 2026-12-18:** custom Studio · three access levels (dev team → Owner → Editor, §5a) · 2-step login · daily email digest of leads · Django admin for the dev team only.

## 1. Who uses it, and where

SPBK runs its business from a phone: TikTok, X and WhatsApp. Assume the person updating the site is **on a phone, on a building site, on mobile data**, between other jobs. Desktop use is the exception, for example a family member or office person doing a batch of edits.

That gives the design rules:
- **Every task can be finished on a 360 px wide phone, one-handed.** Desktop gets more columns, not more features.
- **Task-shaped, not table-shaped.** "Add a finished pool", "Change a price", "Mark a lead as quoted", not "edit model Project".
- **Light on data.** Photos are shrunk on the phone before upload. Pages are server-rendered with very little JavaScript.
- **The site's honesty rule stays visible.** The admin always shows what is *hidden on the public site because it is empty*, so filling it in is the obvious next step.

## 2. Decision: a custom "Studio" for SPBK, Django admin for the dev team only

| Option | Phone experience | Effort | Verdict |
|---|---|---|---|
| Plain Django admin (what exists now) | Usable but cramped: wide tables, tiny editable cells, inline image rows that are painful on a phone | none | Not enough for a phone-first owner |
| Django admin + a modern theme (e.g. Unfold) | Better looking. Still the admin's model-by-model structure, and inlines and list editing are still awkward on phones | ~3 days | A good fallback if time is short |
| **Custom Studio at `/studio/` (recommended)** | Built for the five jobs SPBK actually does, mobile-first, camera upload, big touch targets | ~3–4 weeks | **Recommended** |

The Studio uses the **same models**, so no data moves. **Django admin belongs to the dev team only** (superusers): bulk fixes, user accounts, anything the Studio doesn't cover. It sits at an unguessable path, and SPBK accounts cannot open it even if they find it (§5a).

## 3. What the Studio does (scope)

| Area | Jobs | Notes |
|---|---|---|
| **Home** | New leads this week; leads by source (designer, price card, project, sticky bar…); **"Hidden on your site"** checklist | The checklist is driven by empty fields, e.g. "NCA number missing: the trust section is hidden" or "4 pool types have no price: they show *Free quote*". Each item links to its form. |
| **Leads** (Owner) | Inbox of WhatsApp intents; filter by status, source and date; open one to see the exact message, choices and page; change status (New → Contacted → Site visit → Quoted → Won/Lost); add notes; export CSV | No names or phone numbers are stored (privacy rule). The message text is the same as what arrived in WhatsApp, so the owner can match them. Status buttons are one tap. |
| **Projects** | Add a finished pool as a 3-step wizard: **Basics** (name, county, pool type, size, weeks) → **Photos** (camera or gallery, tag each with a stage, pick before/after) → **Story & publish** (text, TikTok link, preview, publish) | The single most important flow. It must work on site with one bar of signal: drafts save after every step. |
| **Prices** | One card per pool type: price from (KSh), "on request", build time, typical size | Number keypad (`inputmode="numeric"`), thousands separator shown live, "hide price" toggle. |
| **Business details** | Phone/WhatsApp, address, hours, email, NCA no., Google rating and count, warranty, "site visit is free?" | Each field says what it unlocks on the site. |
| **FAQ** | Edit answers, publish the drafts | Drafts are clearly marked. Preview before publishing. |
| **Testimonials & clients** | Add a quote or video link; **consent is required** before publishing; client names need permission | Enforced in the form and the model, not just the UI. |
| **Areas** | Search the 47 counties, write an intro, publish a county page | Warning if a county is published with no intro and no project (a thin page hurts SEO). |
| **Account** | Change password, set up 2-step login, sign out of all devices | |
| **Team** (Owner) | Invite or disable Editors, see who changed what | |

**Out of scope for v1:** blog, editing page layouts, multiple languages, payments, sending WhatsApp messages from the Studio. That needs the paid WhatsApp Business API, and replies already happen in WhatsApp itself.

## 4. Responsive layout

| Width | Navigation | Lists | Forms |
|---|---|---|---|
| **< 640 px (phones)** | Bottom tab bar: Home · Leads · Projects · More | Cards, one per row, key fields only, whole card tappable | One column; **sticky Save bar** at the bottom; native pickers and keypads |
| **640–1023 px (tablets)** | Bottom bar, or a collapsible rail | Two-column card grid | One column, wider |
| **≥ 1024 px (desktop)** | Left sidebar | Real tables with sort, filters in a side panel | Two columns where it helps (e.g. project basics + photos side by side) |

Rules for every screen:
- Touch targets ≥ 44 px, text ≥ 16 px in inputs (stops iOS zooming in), WCAG 2.1 AA contrast. Everything works by keyboard, and every field has a real label.
- **Never a table that needs sideways scrolling on a phone.** Phones get cards.
- Destructive actions (delete project, unpublish) need a confirm step and are never next to Save.
- Works on a slow connection: server-rendered HTML, plain forms. Islands only where they earn their weight (photo uploader, sortable photos).
- Uses E's tokens (navy, aqua, coral, Bricolage/Inter) in a calmer, denser admin style. Coral is only for the main action on each screen.

## 5. Technical design

**Structure.** A new Django app `studio`: its own URLs under `/studio/`, views, forms and templates (`templates/studio/`). It uses the same Tailwind build (Tailwind already scans the templates). It reuses the public site's models; no duplicated data.

**Islands (React-TS, same mounting script).**
- `PhotoUploader`: camera/gallery picker → resize on the phone to max 2400 px, WebP ~0.8 quality (typically 5 MB → ~400 KB) → upload with a progress bar and retry. Tag stage, before/after.
- Reordering: v1 uses ↑/↓ buttons on each photo (works by touch and keyboard, no JS needed). Drag-to-reorder is a later nice-to-have.
- Everything else is plain Django forms (fast, works without JS).

**Images (server).**
- Validate type and size.
- **Strip EXIF location data.** Photos of clients' homes must never publish GPS coordinates.
- Generate WebP widths 480 / 960 / 1600 for `srcset` on the public site.
- Keep files on the media volume for now; moving to Cloudflare R2 later is a storage setting, not a rewrite.

**Model additions (small migrations).**
- `Lead`: `contacted_at`, `updated_at`, `updated_by`.
- `ProjectImage`: generated variants (or a `variants` JSON field).
- `Project`: `draft_step` so the wizard can resume.
- A small `ChangeLog` (who changed what, when) shown on Home. Useful when two people manage the site.

**Users and permissions:** see §5a.

**Security.**
- Login rate limit and lockout (`django-axes`), for both the Studio and Django admin.
- **2-step login (TOTP authenticator app) required for every account**: dev team, Owner and Editor (`django-otp`). The first login walks the user through setting it up, with one-time backup codes they keep safe. Only a superuser can reset someone's 2-step setup.
- Session timeout (Studio: 12 h idle; Django admin: 1 h), secure cookies (already set in production), CSRF on every form.
- Optional later: put `/studio/` and the admin path behind Cloudflare Access as an extra lock.

**Daily email digest (decided).**
- Sent every morning at **07:00 Nairobi time** to the Owner (and optionally Editors), but **only if something happened**. No empty emails.
- Contents: yesterday's new leads (source, pool type, size, county, message), counts by source, leads still "New" after 2 days, and the "Hidden on your site" items still open. One button: "Open the leads in Studio".
- Built as a Django management command, `send_lead_digest`, run by a small scheduler container in the production compose file, and recorded in a `DigestLog` so it never sends twice.
- Needs a **transactional email service** with a verified sending domain (SPF/DKIM on `poolbuilders.co.ke` in Cloudflare DNS), e.g. Brevo, Postmark or Amazon SES. All have free or low-cost tiers at this volume. **Plus SPBK's email address, which is still unknown.**

## 5a. Access levels

Three levels, from most to least access. Enforced on the server in every view, not just by hiding buttons.

| | **Dev team** (superusers) | **Owner** (SPBK) | **Editor** (SPBK staff) |
|---|---|---|---|
| Django admin | ✅ only these accounts | ❌ blocked | ❌ blocked |
| Studio | ✅ everything | ✅ everything below | ✅ where marked |
| Leads: view, status, notes, export | ✅ | ✅ | ❌ |
| Projects & photos: add, edit, publish | ✅ | ✅ | ✅ |
| Pool types: prices, build times, sizes | ✅ | ✅ | ✅ |
| Site details: contact, hours, address, NCA no., rating, warranty | ✅ | ✅ | ✅ |
| FAQ, testimonials, named clients, county pages | ✅ | ✅ | ✅ |
| Delete a project or photo (vs. unpublish) | ✅ | ✅ | ❌ (can unpublish) |
| Manage Editor accounts (invite, disable, reset password) | ✅ | ✅ | ❌ |
| Create Owners, reset 2-step login, site-wide settings | ✅ | ❌ | ❌ |
| Change log (who changed what) | ✅ all | ✅ all | ✅ own changes |

How it's built:
- **Dev team** = Django `is_superuser`. Created with `createsuperuser`. The custom admin site's `has_permission` checks **superuser, not just staff**, so no SPBK account can ever enter the admin.
- **Owner** and **Editor** = Django groups with explicit permissions. `is_staff` stays off for them. A `studio_role` check decorates every Studio view.
- The dev team creates the Owner account. The Owner invites Editors from the Studio (invite link by email, expires in 48 h, 2-step setup on first login).
- Tests cover every cell of this table (an Editor request to a leads URL → 403, and so on).

## 6. Phases

| # | Phase | Output | Effort |
|---|---|---|---|
| 1 | **Design** on the canvas | Phone + desktop screens: Home, Leads list/detail, Project wizard (3 steps), Prices, Business details | 2–3 days |
| 2 | **Foundation** | `studio` app, login / 2-step / lockout, layout shells (bottom bar ↔ sidebar), the three access levels (§5a) incl. locking Django admin to superusers, Editor invites, ChangeLog | 4 days |
| 3 | **Leads + Home + digest** | Inbox, detail, status flow, CSV export, "Hidden on your site" checklist, counts by source, daily email digest + scheduler | 4–5 days |
| 4 | **Projects** | Wizard, PhotoUploader (resize on phone, EXIF strip, variants), PhotoSorter, preview, publish | 5–6 days |
| 5 | **Content forms** | Prices, business details, FAQ, testimonials/clients (consent rules), areas | 3–4 days |
| 6 | **Hardening** | Playwright tests at 360 px and 1280 px for each main flow, accessibility pass, slow-3G check | 2–3 days |
| 7 | **Handover** | Owner + Editor accounts, a one-page phone guide with screenshots, a 30-minute walkthrough | 1 day |

Total about **4 weeks** for one developer. It can run alongside SPBK gathering content, and it should be **ready before launch**, so SPBK can fill in prices, projects and trust facts themselves.

## 7. Done means

- An Owner on a 360 px phone can, without help:
  - add a project with 6 photos over 3G and publish it,
  - change a price,
  - mark a lead as quoted,
  - publish an FAQ answer.
- No screen needs sideways scrolling at 360 px. Lighthouse accessibility ≥ 95 on every Studio page.
- Published photos carry no GPS data (tested).
- Every cell of the access table (§5a) is tested on the server: an Editor cannot open leads or the team page, and no Owner or Editor account can open Django admin.
- The digest arrives at 07:00 when there is news, and never twice.
- Login is rate-limited, and every account (dev team, Owner, Editor) must use 2-step login.

## 8. Decisions

Made on 2026-12-18:
1. **Custom Studio**, not a themed Django admin.
2. **Accounts:** dev team (superusers, the only Django admin users) → Owner (full Studio) → Editor (projects, pools and prices, site details, FAQ, testimonials, areas). See §5a.
3. **2-step login required** for every account.
4. **Daily email digest** of new leads.

Still needed before the digest and invites can go live:
- **SPBK's email address** for the Owner account and the digest. It isn't stated anywhere public.
- **An email-sending service** (Brevo, Postmark or Amazon SES) and access to Cloudflare DNS to verify `poolbuilders.co.ke` for sending. This depends on the domain being sorted out first.
- **Which leads Editors see.** The table assumes **none** (leads are sales information). Say if Editors should see them too.
