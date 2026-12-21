"""Studio: access levels (PLAN-ADMIN.md §5a), sign-in with 2-step, and every main task."""

import time
from datetime import timedelta
from io import BytesIO

import pytest
from django.contrib.auth.models import Group, User
from django.core import mail
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone
from django_otp import DEVICE_ID_SESSION_KEY
from django_otp.oath import TOTP
from django_otp.plugins.otp_totp.models import TOTPDevice
from PIL import Image

from areas.models import County
from catalog.models import PoolType
from core.models import SiteSettings
from faq.models import FAQ
from leads.models import Lead
from portfolio.models import Project, ProjectImage
from studio.digest import send_for
from studio.models import ChangeLog, DigestLog, Invite
from studio.roles import set_role

pytestmark = pytest.mark.django_db
PASSWORD = "pool-builder-test-pass"


@pytest.fixture(autouse=True)
def _media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


def make_user(role: str, email=None) -> User:
    email = email or f"{role}@example.com"
    if role == "dev":
        return User.objects.create_superuser(email, email, PASSWORD, first_name="Dev")
    user = User.objects.create_user(email, email, PASSWORD, first_name=role.title())
    set_role(user, role)
    return user


def totp_code(device: TOTPDevice) -> str:
    t = TOTP(device.bin_key, device.step, device.t0, device.digits, device.drift)
    t.time = time.time()
    return str(t.token()).zfill(device.digits)


def signed_in(client, role: str, email=None) -> User:
    """Logged in AND past 2-step, like a real session."""
    user = make_user(role, email)
    device = TOTPDevice.objects.create(user=user, name="app", confirmed=True)
    client.force_login(user)
    session = client.session
    session[DEVICE_ID_SESSION_KEY] = device.persistent_id
    session.save()
    return user


def a_lead(**kw) -> Lead:
    defaults = dict(source="designer", shape="L-shape", size="Large (10 × 5 m)", extras=["Jacuzzi"], county_text="Diani",
                    message_text="Hi SPBK! I designed a pool on your website.\nShape: L-shape")
    defaults.update(kw)
    return Lead.objects.create(**defaults)


def a_project(**kw) -> Project:
    defaults = dict(title="Diani family pool", slug="diani-family-pool", county=County.objects.get(name="Kwale"),
                    pool_type=PoolType.objects.get(slug="family-pool"))
    defaults.update(kw)
    return Project.objects.create(**defaults)


def jpeg_with_gps(name="site.jpg", size=(3000, 2000)) -> SimpleUploadedFile:
    img = Image.new("RGB", size, (41, 182, 216))
    exif = img.getexif()
    exif[0x010F] = "PhoneMaker"
    gps = exif.get_ifd(0x8825)
    gps[1], gps[2], gps[3], gps[4] = "S", (4.0, 17.0, 0.0), "E", (39.0, 34.0, 0.0)  # Diani
    out = BytesIO()
    img.save(out, "JPEG", exif=exif.tobytes())
    return SimpleUploadedFile(name, out.getvalue(), content_type="image/jpeg")


# --- Access levels ---------------------------------------------------------------------------

PAGES = ["home", "projects", "project_new", "prices", "details", "faq", "testimonials", "areas", "account", "more"]
OWNER_ONLY = ["leads", "leads_export", "team"]


@pytest.mark.parametrize("role", ["dev", "owner", "editor"])
def test_access_table(client, role):
    signed_in(client, role)
    for name in PAGES:
        assert client.get(reverse(f"studio:{name}")).status_code == 200, name
    for name in OWNER_ONLY:
        expected = 403 if role == "editor" else 200
        assert client.get(reverse(f"studio:{name}")).status_code == expected, name
    lead = a_lead()
    assert client.get(reverse("studio:lead", args=[lead.pk])).status_code == (403 if role == "editor" else 200)


def test_editor_cannot_change_a_lead_by_posting(client):
    signed_in(client, "editor")
    lead = a_lead()
    assert client.post(reverse("studio:lead", args=[lead.pk]), {"status": "won"}).status_code == 403
    lead.refresh_from_db()
    assert lead.status == "new"


def test_editor_tabs_have_no_leads(client):
    signed_in(client, "editor")
    html = client.get(reverse("studio:home")).content.decode()
    assert reverse("studio:leads") not in html and "NEW LEADS" not in html


def test_not_signed_in_goes_to_login(client):
    r = client.get(reverse("studio:prices"))
    assert r.status_code == 302 and r.url.startswith(reverse("studio:login"))


def test_password_without_2_step_is_not_enough(client):
    user = make_user("owner")
    client.force_login(user)
    r = client.get(reverse("studio:home"))
    assert r.status_code == 302 and r.url.startswith(reverse("studio:setup_2fa"))
    TOTPDevice.objects.create(user=user, name="app", confirmed=True)
    r = client.get(reverse("studio:home"))
    assert r.url.startswith(reverse("studio:verify"))


def test_account_without_a_role_is_refused(client):
    plain = User.objects.create_user("x@example.com", "x@example.com", PASSWORD)
    r = client.post(reverse("studio:login"), {"username": "x@example.com", "password": PASSWORD})
    assert r.status_code == 200 and "no Studio access" in r.content.decode()
    assert "_auth_user_id" not in client.session
    assert plain.is_staff is False


# --- Django admin: dev team only ------------------------------------------------------------

def test_admin_is_not_at_the_default_path(client):
    assert client.get("/admin/").status_code == 404


@pytest.mark.parametrize("role", ["owner", "editor"])
def test_spbk_accounts_can_never_open_the_dev_admin(client, settings, role):
    user = signed_in(client, role)
    assert user.is_staff is False
    for path in ["", "leads/lead/", "auth/user/"]:
        r = client.get("/" + settings.ADMIN_PATH + path, follow=True)
        assert r.redirect_chain[-1][0] == reverse("studio:home"), path
        assert "SPBK dev admin" not in r.content.decode()


def test_dev_admin_needs_superuser_and_2_step(client, settings):
    user = make_user("dev")
    client.force_login(user)
    r = client.get("/" + settings.ADMIN_PATH, follow=True)
    final = r.redirect_chain[-1][0]
    assert final.startswith(reverse("studio:setup_2fa")) or final.startswith(reverse("studio:verify")) or final.startswith(reverse("studio:login"))
    assert "SPBK dev admin" not in r.content.decode()
    client.logout()
    signed_in(client, "dev", email="dev2@example.com")
    assert client.get("/" + settings.ADMIN_PATH).status_code == 200


def test_robots_does_not_reveal_the_admin_path(client, settings):
    robots = client.get("/robots.txt").content.decode()
    assert settings.ADMIN_PATH.strip("/") not in robots and "Disallow: /studio/" in robots


# --- Sign-in flow ---------------------------------------------------------------------------

def test_first_sign_in_sets_up_2_step_and_shows_backup_codes(client):
    make_user("owner")
    r = client.post(reverse("studio:login"), {"username": "OWNER@example.com", "password": PASSWORD})
    assert r.status_code == 302 and r.url.startswith(reverse("studio:setup_2fa"))
    page = client.get(reverse("studio:setup_2fa"))
    assert "<svg" in page.content.decode()  # QR code
    device = TOTPDevice.objects.get(user__username="owner@example.com")
    assert client.post(reverse("studio:setup_2fa"), {"code": "000000"}).status_code == 200  # wrong code: stay
    r = client.post(reverse("studio:setup_2fa"), {"code": totp_code(device)})
    assert "Too many tries" in r.content.decode()  # guessing is slowed down, even for a right code
    device.refresh_from_db()
    device.throttle_reset()
    r = client.post(reverse("studio:setup_2fa"), {"code": totp_code(device)})
    assert r.url.startswith(reverse("studio:backup_codes"))
    codes_page = client.get(r.url).content.decode()
    assert codes_page.count('<li class="text-center">') == 10
    assert client.get(reverse("studio:backup_codes")).status_code == 302  # shown once only
    assert client.get(reverse("studio:home")).status_code == 200


def test_code_step_and_trusted_phone(client):
    user = make_user("editor")
    device = TOTPDevice.objects.create(user=user, name="app", confirmed=True)
    client.post(reverse("studio:login"), {"username": user.username, "password": PASSWORD})
    r = client.post(reverse("studio:verify"), {"code": totp_code(device), "trust": "on"})
    assert r.status_code == 302 and client.get(reverse("studio:home")).status_code == 200
    assert "studio_trust" in r.cookies
    client.post(reverse("studio:logout"))
    r = client.post(reverse("studio:login"), {"username": user.username, "password": PASSWORD})
    assert r.url == reverse("studio:home")  # trusted phone: no code needed


def test_lockout_after_5_wrong_passwords(client):
    make_user("owner")
    for _ in range(5):
        client.post(reverse("studio:login"), {"username": "owner@example.com", "password": "wrong"})
    r = client.post(reverse("studio:login"), {"username": "owner@example.com", "password": PASSWORD})
    assert r.status_code == 429


# --- Leads -----------------------------------------------------------------------------------

def test_status_change_is_one_tap_and_logged(client):
    signed_in(client, "owner")
    lead = a_lead()
    client.post(reverse("studio:lead", args=[lead.pk]), {"status": "contacted"})
    lead.refresh_from_db()
    assert lead.status == "contacted" and lead.contacted_at and lead.updated_by.username == "owner@example.com"
    assert ChangeLog.objects.filter(summary__icontains="Contacted").exists()
    client.post(reverse("studio:lead", args=[lead.pk]), {"notes": "Site visit Saturday"})
    lead.refresh_from_db()
    assert lead.notes == "Site visit Saturday" and lead.status == "contacted"


def test_leads_filter_search_and_export(client):
    signed_in(client, "owner")
    a_lead(county_text="Diani")
    a_lead(county_text="Kisumu", status="won")
    html = client.get(reverse("studio:leads") + "?status=won").content.decode()
    assert "Kisumu" in html and "Diani" not in html
    csv_text = client.get(reverse("studio:leads_export") + "?q=diani").content.decode()
    assert "Diani" in csv_text and "Kisumu" not in csv_text and csv_text.startswith("created_at,source,status")


# --- Projects --------------------------------------------------------------------------------

def test_wizard_creates_a_draft_then_publishes(client):
    signed_in(client, "editor")
    r = client.post(reverse("studio:project_new"), {
        "title": "Diani family pool", "county": County.objects.get(name="Kwale").pk,
        "pool_type": PoolType.objects.get(slug="family-pool").pk, "length_m": "8", "width_m": "4", "weeks_on_site": "9"})
    project = Project.objects.get()
    assert r.url == reverse("studio:project_photos", args=[project.pk])
    assert project.published is False and project.slug == "diani-family-pool"
    # publishing without photos is refused
    r = client.post(reverse("studio:project_publish", args=[project.pk]), {"intent": "publish", "story": ""})
    assert r.status_code == 200 and "at least one photo" in r.content.decode()
    client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": jpeg_with_gps()})
    photo = project.images.get()
    client.post(reverse("studio:photo_action", args=[project.pk, photo.pk]), {"action": "after"})
    r = client.post(reverse("studio:project_publish", args=[project.pk]), {"intent": "publish", "story": "Done in 9 weeks."})
    project.refresh_from_db()
    assert project.published and project.cover.name == photo.image.name
    assert client.get(reverse("portfolio:detail", args=[project.slug])).status_code == 200


def test_uploaded_photos_lose_their_gps_and_get_smaller_copies(client):
    signed_in(client, "editor")
    project = a_project()
    r = client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": jpeg_with_gps()}, HTTP_ACCEPT="application/json")
    assert r.status_code == 201 and r.json()["saved"] == 1
    photo = project.images.get()
    assert photo.image.name.endswith(".webp") and max(photo.width, photo.height) == 2400
    with default_storage.open(photo.image.name) as f:
        stored = Image.open(f)
        stored.load()
        assert stored.format == "WEBP"
        assert not stored.getexif() and "exif" not in stored.info
    assert sorted(photo.variants) == ["1600", "480", "960"]
    assert "480w" in photo.srcset


def test_non_images_are_rejected(client):
    signed_in(client, "editor")
    project = a_project()
    bad = SimpleUploadedFile("notes.jpg", b"not really a photo", content_type="image/jpeg")
    r = client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": bad}, HTTP_ACCEPT="application/json")
    assert r.status_code == 400 and project.images.count() == 0


def test_before_and_after_are_one_each(client):
    signed_in(client, "editor")
    project = a_project()
    for _ in range(2):
        client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": jpeg_with_gps(size=(800, 600))})
    p1, p2 = project.images.all()
    url = lambda p: reverse("studio:photo_action", args=[project.pk, p.pk])  # noqa: E731
    client.post(url(p1), {"action": "before"})
    client.post(url(p2), {"action": "before"})
    p1.refresh_from_db(), p2.refresh_from_db()
    assert (p1.is_before, p2.is_before) == (False, True)
    client.post(url(p2), {"action": "after"})
    p2.refresh_from_db()
    assert p2.is_after and not p2.is_before
    client.post(url(p1), {"action": "stage", "stage": "shell"})
    p1.refresh_from_db()
    assert p1.stage == "shell"


def test_editor_can_unpublish_but_not_delete(client):
    signed_in(client, "editor")
    project = a_project(published=True)
    client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": jpeg_with_gps(size=(800, 600))})
    photo = project.images.get()
    assert client.post(reverse("studio:photo_action", args=[project.pk, photo.pk]), {"action": "delete"}).status_code == 403
    assert client.post(reverse("studio:project_delete", args=[project.pk])).status_code == 403
    client.post(reverse("studio:project_unpublish", args=[project.pk]))
    project.refresh_from_db()
    assert project.published is False and Project.objects.count() == 1


def test_owner_can_delete_and_files_go_too(client):
    signed_in(client, "owner")
    project = a_project()
    client.post(reverse("studio:photo_upload", args=[project.pk]), {"photo": jpeg_with_gps(size=(800, 600))})
    name = project.images.get().image.name
    client.post(reverse("studio:project_delete", args=[project.pk]))
    assert not Project.objects.exists() and not ProjectImage.objects.exists() and not default_storage.exists(name)


# --- Prices, details, content -----------------------------------------------------------------

def test_prices_accept_commas_and_go_live(client):
    signed_in(client, "editor")
    types = list(PoolType.objects.filter(active=True))
    data = {"form-TOTAL_FORMS": len(types), "form-INITIAL_FORMS": len(types)}
    for i, t in enumerate(types):
        data[f"form-{i}-id"] = t.pk
        data[f"form-{i}-price_from_kes"] = "KSh 2,500,000" if t.slug == "family-pool" else ""
        data[f"form-{i}-build_time"] = "about 8 weeks" if t.slug == "family-pool" else ""
        data[f"form-{i}-typical_size"] = ""
    assert client.post(reverse("studio:prices"), data).status_code == 302
    assert PoolType.objects.get(slug="family-pool").price_from_kes == 2_500_000
    assert "From KSh 2,500,000" in client.get("/").content.decode()


def test_site_details_normalise_whatsapp_and_need_the_full_google_trio(client):
    signed_in(client, "editor")
    base = {"phone_display": "0714 855 296", "whatsapp_number": "0714 855 296", "site_visit": ""}
    assert client.post(reverse("studio:details"), {**base, "nca_reg_no": "NCA-123"}).status_code == 302
    site = SiteSettings.load()
    assert site.whatsapp_number == "254714855296" and site.nca_reg_no == "NCA-123"
    r = client.post(reverse("studio:details"), {**base, "google_rating": "4.8"})
    assert r.status_code == 200 and "together" in r.content.decode()
    r = client.post(reverse("studio:details"), {**base, "whatsapp_number": "12345"})
    assert r.status_code == 200 and "Kenyan mobile" in r.content.decode()


def test_testimonial_needs_consent_to_publish(client):
    signed_in(client, "editor")
    r = client.post(reverse("studio:testimonial_new"), {"name": "Wanjiku", "quote": "Great pool", "published": "on"})
    assert r.status_code == 200 and "agreement" in r.content.decode()
    client.post(reverse("studio:testimonial_new"), {"name": "Wanjiku", "quote": "Great pool", "published": "on", "consent_given": "on"})
    assert client.get("/").content.decode().count("Great pool") == 1


def test_draft_faq_text_cannot_be_published(client):
    signed_in(client, "editor")
    draft = FAQ.objects.filter(published=False).first()
    r = client.post(reverse("studio:faq_edit", args=[draft.pk]), {"question": draft.question, "answer": draft.answer, "published": "on"})
    assert r.status_code == 200 and "draft text" in r.content.decode()


def test_empty_county_page_cannot_be_published(client):
    signed_in(client, "editor")
    kwale = County.objects.get(name="Kwale")
    r = client.post(reverse("studio:county", args=[kwale.pk]), {"towns": "Diani", "intro": "", "published": "on"})
    assert r.status_code == 200
    client.post(reverse("studio:county", args=[kwale.pk]), {"towns": "Diani", "intro": "Pools on the south coast.", "published": "on"})
    assert client.get("/swimming-pool-builders/kwale/").status_code == 200


def test_hidden_checklist_follows_the_data(client):
    signed_in(client, "owner")
    html = client.get(reverse("studio:home")).content.decode()
    assert "NCA registration number" in html and "Prices for 6 pool types" in html
    site = SiteSettings.load()
    site.nca_reg_no = "NCA-1"
    site.save()
    assert "NCA registration number" not in client.get(reverse("studio:home")).content.decode()


# --- Team & invites ---------------------------------------------------------------------------

def test_owner_invites_an_editor_who_joins_without_admin_access(client):
    signed_in(client, "owner")
    client.post(reverse("studio:team"), {"email": "Helper@Example.com", "role": "owner"})  # owners can't make owners
    invite = Invite.objects.get()
    assert invite.role == "editor" and invite.email == "helper@example.com"
    assert len(mail.outbox) == 1 and invite.token in mail.outbox[0].body
    client.logout()
    r = client.post(reverse("studio:accept_invite", args=[invite.token]), {"first_name": "Helper", "password1": "a long new password", "password2": "a long new password"})
    assert r.url == reverse("studio:setup_2fa")
    user = User.objects.get(username="helper@example.com")
    assert list(user.groups.values_list("name", flat=True)) == ["Editor"] and not user.is_staff and not user.is_superuser
    assert client.get(reverse("studio:accept_invite", args=[invite.token])).status_code == 410  # used once


def test_expired_invite(client):
    invite = Invite.objects.create(email="late@example.com")
    Invite.objects.filter(pk=invite.pk).update(created_at=timezone.now() - timedelta(hours=49))
    assert client.get(reverse("studio:accept_invite", args=[invite.token])).status_code == 410


def test_owner_manages_editors_only(client):
    owner = signed_in(client, "owner")
    editor = make_user("editor")
    other_owner = make_user("owner", email="owner2@example.com")
    client.post(reverse("studio:team_toggle", args=[editor.pk]))
    editor.refresh_from_db()
    assert editor.is_active is False
    assert client.post(reverse("studio:team_toggle", args=[other_owner.pk])).status_code == 403
    assert client.post(reverse("studio:team_toggle", args=[owner.pk])).status_code == 403


# --- Daily digest -----------------------------------------------------------------------------

def test_digest_sends_once_and_only_with_news(settings):
    make_user("owner")
    today = timezone.localdate()
    assert send_for(today) == "no-news" and len(mail.outbox) == 0
    DigestLog.objects.all().delete()
    lead = a_lead()
    Lead.objects.filter(pk=lead.pk).update(created_at=timezone.now() - timedelta(days=1))
    assert send_for(today) == "sent"
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["owner@example.com"]
    assert "1 new lead" in mail.outbox[0].subject and "Diani" in mail.outbox[0].body
    assert send_for(today) == "already-done" and len(mail.outbox) == 1


def test_digest_reports_leads_waiting(settings):
    make_user("owner")
    lead = a_lead()
    Lead.objects.filter(pk=lead.pk).update(created_at=timezone.now() - timedelta(days=4))
    assert send_for(timezone.localdate()) == "sent"
    assert "still waiting" in mail.outbox[0].subject


def test_groups_exist():
    assert set(Group.objects.values_list("name", flat=True)) >= {"Owner", "Editor"}


def test_every_password_field_has_a_show_hide_toggle(client):
    import re

    def toggles(html):
        # each password input has a toggle pointing at its id
        ids = re.findall(r'<input[^>]*type="password"[^>]*id="([^"]+)"|<input[^>]*id="([^"]+)"[^>]*type="password"', html)
        ids = {a or b for a, b in ids}
        targets = set(re.findall(r'data-reveal="([^"]+)"', html))
        return ids, targets

    ids, targets = toggles(client.get(reverse("studio:login")).content.decode())
    assert ids == targets == {"password"}

    invite = Invite.objects.create(email="new@example.com")
    ids, targets = toggles(client.get(reverse("studio:accept_invite", args=[invite.token])).content.decode())
    assert len(ids) == 2 and ids == targets

    signed_in(client, "owner")
    ids, targets = toggles(client.get(reverse("studio:account")).content.decode())
    assert len(ids) == 3 and ids == targets  # old, new, new again
