import csv
import logging
from datetime import timedelta

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.forms import PasswordChangeForm
from django.contrib.auth.models import User
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Count, Max, Q
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.text import slugify
from django.views.decorators.http import require_POST

from areas.models import County
from catalog.models import Look, MaterialOption, PoolType
from core.models import SiteSettings
from faq.models import FAQ
from designs.builder import builder_view
from designs.spec import read as read_design
from designs.views import plan_svg
from leads.models import Lead, LeadFile
from portfolio.models import NamedClient, Project, ProjectImage, Testimonial

from . import roles
from .changelog import log
from .checklist import hidden_items
from .forms import (CountyForm, FAQForm, InviteForm, NamedClientForm, PriceFormSet, ProjectBasicsForm,
                    ProjectPublishForm, SiteDetailsForm, TestimonialForm, LookForm, MaterialOptionForm,
                    BuilderSettingsForm, LeadFileForm)
from .images import delete_with_variants, process_upload
from .lead_files import save_lead_file
from .models import BuilderSettings, ChangeLog, Invite
from .roles import ALL, OWNERS, studio_view
from .views_auth import _new_backup_codes

STATUS_ORDER = [s for s, _ in Lead.STATUSES]
logger = logging.getLogger(__name__)


# --- Home --------------------------------------------------------------------------------------

@studio_view(*ALL)
def home(request):
    now = timezone.now()
    ctx = {"hidden": hidden_items()}
    if request.studio_role in OWNERS:
        week_ago = now - timedelta(days=7)
        new = Lead.objects.filter(status="new")
        by_source = (Lead.objects.filter(created_at__gte=week_ago).values("source").annotate(n=Count("id")).order_by("-n"))
        labels = dict(Lead.SOURCES)
        by_origin = Lead.objects.filter(created_at__gte=week_ago).values("utm_source").annotate(n=Count("id"))
        ctx.update(
            new_count=new.filter(created_at__gte=now - timedelta(days=1)).count(),
            new_total=new.count(),
            waiting=new.filter(created_at__lt=now - timedelta(days=2)).count(),
            week_total=sum(r["n"] for r in by_source),
            by_source=bar_rows([(labels.get(r["source"], r["source"]), r["n"]) for r in by_source]),
            by_origin=bar_rows(origin_counts(by_origin)),
        )
        changes = ChangeLog.objects.select_related("user")[:6]
    else:
        changes = ChangeLog.objects.filter(user=request.user)[:6]
    ctx["changes"] = changes
    ctx["drafts"] = Project.objects.filter(published=False).order_by("-updated_at")[:3]
    return render(request, "studio/home.html", ctx)


ORIGINS = [("TikTok", {"tiktok"}), ("X", {"x", "twitter"})]


def origin_counts(rows) -> list[tuple[str, int]]:
    """Leads grouped by utm_source: TikTok, X, Other (any other tag), Direct (no tag). Empty groups left out."""
    totals = {"TikTok": 0, "X": 0, "Other": 0, "Direct": 0}
    for r in rows:
        tag = (r["utm_source"] or "").strip().lower()
        name = "Direct" if not tag else next((n for n, tags in ORIGINS if tag in tags), "Other")
        totals[name] += r["n"]
    return sorted(((k, v) for k, v in totals.items() if v), key=lambda kv: -kv[1])


def bar_rows(counts: list[tuple[str, int]]) -> list[dict]:
    """Rows for studio/_bars.html; bars are relative to the largest, never thinner than a dot."""
    peak = max((n for _, n in counts), default=1)
    return [{"label": label, "n": n, "pct": max(4, round(n / peak * 100))} for label, n in counts]


# --- Leads (Owner + dev team) ------------------------------------------------------------------

def _filtered_leads(request):
    qs = Lead.objects.all()
    status = request.GET.get("status", "")
    q = (request.GET.get("q") or "").strip()
    if status in STATUS_ORDER:
        qs = qs.filter(status=status)
    if q:
        qs = qs.filter(Q(county_text__icontains=q) | Q(pool_type__icontains=q) | Q(notes__icontains=q)
                       | Q(message_text__icontains=q) | Q(shape__icontains=q))
    return qs, status, q


@studio_view(*OWNERS)
def leads(request):
    qs, status, q = _filtered_leads(request)
    counts = dict(Lead.objects.values_list("status").annotate(n=Count("id")))
    chips = [{"value": "", "label": "All", "n": sum(counts.values())}] + [
        {"value": v, "label": label, "n": counts.get(v, 0)} for v, label in Lead.STATUSES]
    selected = None
    if request.GET.get("lead"):
        selected = Lead.objects.filter(pk=request.GET["lead"]).first()
    page = list(qs[:200])
    if selected is None and page:
        selected = page[0]
    return render(request, "studio/leads.html", {"leads": page, "chips": chips, "status": status, "q": q,
                                                 "selected": selected, "statuses": Lead.STATUSES})


@studio_view(*OWNERS)
def lead_detail(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    if request.method == "POST":
        new_status = request.POST.get("status")
        if new_status in STATUS_ORDER and new_status != lead.status:
            if lead.status == "new" and not lead.contacted_at:
                lead.contacted_at = timezone.now()
            lead.status = new_status
            log(request, f"Marked a lead as {lead.get_status_display()}", reverse("studio:lead", args=[lead.pk]))
            messages.success(request, f"Saved: status is now {lead.get_status_display()}.")
        if "notes" in request.POST:
            lead.notes = request.POST["notes"][:4000]
            messages.success(request, "Notes saved.")
        lead.updated_by = request.user
        lead.save()
        back = request.POST.get("back") or reverse("studio:lead", args=[lead.pk])
        return redirect(back if back.startswith("/studio/") else reverse("studio:lead", args=[lead.pk]))
    return render(request, "studio/lead.html", {"lead": lead, "statuses": Lead.STATUSES, **_builder_context(lead),
                                                "first_line": (lead.message_text or "").splitlines()[0] if lead.message_text else ""})


def _builder_context(lead) -> dict:
    """The builder view of the lead's saved design, if it has one that still reads."""
    saved = lead.design
    shared = read_design(saved.query) if saved else None
    if not shared:
        return {"files": lead.files.all(), "file_form": LeadFileForm()}
    from core import content

    return {
        "saved": saved,
        "builder": builder_view(shared),
        "plan": plan_svg(shared),
        "viewer_props": {"query": shared.query, "materials": content.materials()},
        "files": lead.files.all(),
        "file_form": LeadFileForm(),
    }


@studio_view(*OWNERS)
def lead_job_sheet(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    ctx = _builder_context(lead)
    if "builder" not in ctx:
        raise Http404
    return render(request, "studio/job_sheet.html", {"lead": lead, **ctx})


@studio_view(*OWNERS)
@require_POST
def lead_file_upload(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    form = LeadFileForm(request.POST, request.FILES)
    if form.is_valid():
        try:
            f = save_lead_file(lead, form.cleaned_data["file"], request.user)
            log(request, f"Added {f.get_kind_display().lower()} “{f.name}” to a lead", reverse("studio:lead", args=[lead.pk]))
            messages.success(request, f"Added {f.name}.")
        except ValidationError as e:
            messages.error(request, " ".join(e.messages))
    else:
        messages.error(request, "Choose a file first.")
    return redirect(reverse("studio:lead", args=[lead.pk]) + "#files")


@studio_view(*OWNERS)
def lead_file(request, pk, file_pk):
    f = get_object_or_404(LeadFile, pk=file_pk, lead_id=pk)
    if request.method == "POST":
        f.file.delete(save=False)
        f.delete()
        log(request, f"Removed “{f.name}” from a lead", reverse("studio:lead", args=[pk]))
        messages.success(request, f"Removed {f.name}.")
        return redirect(reverse("studio:lead", args=[pk]) + "#files")
    is_pdf = f.kind == "survey"
    response = FileResponse(f.file.open("rb"), content_type="application/pdf" if is_pdf else "image/webp",
                            as_attachment=is_pdf, filename=f.name if is_pdf else None)
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


@studio_view(*OWNERS)
def builder_settings(request):
    obj = BuilderSettings.load()
    form = BuilderSettingsForm(request.POST or None, instance=obj)
    if request.method == "POST" and form.is_valid():
        form.save()
        if form.changed_data:
            log(request, "Updated builder settings: " + ", ".join(str(form.fields[n].label) for n in form.changed_data), reverse("studio:builder"))
        messages.success(request, "Saved. Lead measurements use them now.")
        return redirect("studio:builder")
    return render(request, "studio/simple_form.html", {"form": form, "obj": obj, "noun": "builder settings",
                                                       "heading": "Builder settings", "list_url": reverse("studio:more")})


@studio_view(*OWNERS)
def leads_export(request):
    qs, _, _ = _filtered_leads(request)
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="spbk-leads-{timezone.localdate():%Y-%m-%d}.csv"'
    writer = csv.writer(response)
    fields = ["created_at", "source", "status", "pool_type", "shape", "size", "extras", "county_text", "page_url",
              "utm_source", "utm_medium", "utm_campaign", "notes"]
    writer.writerow(fields)
    for lead in qs:
        writer.writerow([timezone.localtime(lead.created_at).strftime("%Y-%m-%d %H:%M") if f == "created_at"
                         else ", ".join(lead.extras or []) if f == "extras" else getattr(lead, f) for f in fields])
    return response


# --- Projects (everyone; delete = owners) ------------------------------------------------------

def _unique_slug(title: str, exclude_pk=None) -> str:
    base = slugify(title)[:60] or "pool"
    slug, n = base, 2
    while Project.objects.filter(slug=slug).exclude(pk=exclude_pk).exists():
        slug, n = f"{base}-{n}", n + 1
    return slug


@studio_view(*ALL)
def projects(request):
    items = Project.objects.select_related("county", "pool_type").annotate(photo_count=Count("images")).order_by("published", "-updated_at")
    return render(request, "studio/projects.html", {"projects": items})


@studio_view(*ALL)
def project_basics(request, pk=None):
    project = get_object_or_404(Project, pk=pk) if pk else None
    form = ProjectBasicsForm(request.POST or None, instance=project)
    if request.method == "POST" and form.is_valid():
        obj = form.save(commit=False)
        if obj.pk is None:
            obj.slug = _unique_slug(obj.title)
            obj.published = False
        obj.draft_step = max(obj.draft_step, 2)
        obj.save()
        log(request, f"{'Updated' if project else 'Started'} the project “{obj.title}”", reverse("studio:project_photos", args=[obj.pk]))
        return redirect("studio:project_photos", pk=obj.pk)
    return render(request, "studio/project_basics.html", {"form": form, "project": project, "step": 1})


@studio_view(*ALL)
def project_photos(request, pk):
    project = get_object_or_404(Project, pk=pk)
    return render(request, "studio/project_photos.html", {
        "project": project, "photos": project.images.all(), "stages": ProjectImage.STAGES, "step": 2,
        "uploader_props": {"uploadUrl": reverse("studio:photo_upload", args=[project.pk]),
                           "maxSide": 2400, "maxMb": settings.STUDIO_MAX_UPLOAD_MB},
    })


@studio_view(*ALL)
@require_POST
def photo_upload(request, pk):
    """Takes one photo per request (the island sends them one by one, shrunk on the phone).
    Plain-form fallback: several files in `photos`."""
    project = get_object_or_404(Project, pk=pk)
    files = request.FILES.getlist("photos") or request.FILES.getlist("photo")
    wants_json = request.headers.get("Accept", "").startswith("application/json")
    if not files:
        if wants_json:
            return JsonResponse({"error": "No photo received."}, status=400)
        messages.error(request, "Choose at least one photo.")
        return redirect("studio:project_photos", pk=pk)
    next_order = (project.images.aggregate(m=Max("order"))["m"] or 0) + 1
    saved, errors = 0, []
    for f in files:
        try:
            info = process_upload(f)
        except ValidationError as e:
            errors.append(f"{f.name}: {e.messages[0]}")
            continue
        ProjectImage.objects.create(project=project, image=info["name"], width=info["width"], height=info["height"],
                                    variants=info["variants"], alt=f"{project.title}, {project.county.name}",
                                    stage="finished", order=next_order)
        next_order += 1
        saved += 1
    if saved:
        log(request, f"Added {saved} photo{'s' if saved > 1 else ''} to “{project.title}”", reverse("studio:project_photos", args=[pk]))
        project.draft_step = max(project.draft_step, 3)
        project.save(update_fields=["draft_step", "updated_at"])
    if wants_json:
        return JsonResponse({"saved": saved, "errors": errors}, status=201 if saved else 400)
    for e in errors:
        messages.error(request, e)
    if saved:
        messages.success(request, f"{saved} photo{'s' if saved > 1 else ''} added. Tag each one with its stage.")
    return redirect("studio:project_photos", pk=pk)


@studio_view(*ALL)
@require_POST
def photo_action(request, pk, photo_pk):
    project = get_object_or_404(Project, pk=pk)
    photo = get_object_or_404(ProjectImage, pk=photo_pk, project=project)
    action = request.POST.get("action")
    if action == "stage" and request.POST.get("stage") in dict(ProjectImage.STAGES):
        photo.stage = request.POST["stage"]
        photo.save(update_fields=["stage"])
    elif action == "alt":
        photo.alt = (request.POST.get("alt") or photo.alt)[:160]
        photo.save(update_fields=["alt"])
    elif action in ("before", "after"):
        field = "is_before" if action == "before" else "is_after"
        other = "is_after" if action == "before" else "is_before"
        turn_on = not getattr(photo, field)
        project.images.update(**{field: False})
        if turn_on:
            setattr(photo, field, True)
            setattr(photo, other, False)
            photo.save(update_fields=["is_before", "is_after"])
    elif action in ("up", "down"):
        ordered = list(project.images.all())
        i = ordered.index(photo)
        j = i - 1 if action == "up" else i + 1
        if 0 <= j < len(ordered):
            ordered[i], ordered[j] = ordered[j], ordered[i]
            for n, p in enumerate(ordered):
                if p.order != n:
                    p.order = n
                    p.save(update_fields=["order"])
    elif action == "delete":
        if request.studio_role not in OWNERS:
            raise PermissionDenied("Only the Owner can delete photos.")
        delete_with_variants(photo.image.name, photo.variants)
        photo.delete()
        log(request, f"Deleted a photo from “{project.title}”")
    # Photos and captions are part of the project page: its sitemap lastmod should move too.
    Project.objects.filter(pk=project.pk).update(updated_at=timezone.now())
    return redirect(reverse("studio:project_photos", args=[pk]) + f"#photo-{photo_pk}")


@studio_view(*ALL)
def project_publish(request, pk):
    project = get_object_or_404(Project, pk=pk)
    form = ProjectPublishForm(request.POST or None, instance=project)
    if request.method == "POST" and form.is_valid():
        obj = form.save(commit=False)
        publish = request.POST.get("intent") == "publish"
        if publish and not project.images.exists():
            form.add_error(None, "Add at least one photo before publishing.")
        else:
            cover = project.after_image or project.images.filter(stage="finished").last() or project.images.last()
            if cover:
                obj.cover = cover.image.name
                obj.cover_alt = cover.alt
            if publish:
                obj.published = True
            obj.draft_step = 3
            obj.save()
            if publish:
                log(request, f"Published “{obj.title}”", reverse("portfolio:detail", args=[obj.slug]))
                messages.success(request, "Published. It’s live on the website now.")
            else:
                messages.success(request, "Draft saved.")
            return redirect("studio:projects")
    preview_photo = project.after_image or project.images.last()
    return render(request, "studio/project_publish.html", {"form": form, "project": project, "step": 3, "preview_photo": preview_photo})


@studio_view(*ALL)
@require_POST
def project_unpublish(request, pk):
    project = get_object_or_404(Project, pk=pk)
    project.published = False
    project.save(update_fields=["published", "updated_at"])
    log(request, f"Took “{project.title}” off the website")
    messages.success(request, f"“{project.title}” is no longer on the website. It’s kept as a draft.")
    return redirect("studio:projects")


@studio_view(*OWNERS)
def project_delete(request, pk):
    project = get_object_or_404(Project, pk=pk)
    if request.method == "POST":
        with transaction.atomic():
            for photo in project.images.all():
                delete_with_variants(photo.image.name, photo.variants)
            title = project.title
            project.delete()
        log(request, f"Deleted the project “{title}”")
        messages.success(request, f"Deleted “{title}”.")
        return redirect("studio:projects")
    return render(request, "studio/confirm_delete.html", {"thing": f"the project “{project.title}” and its {project.images.count()} photos",
                                                          "cancel": reverse("studio:projects")})


# --- Prices & site details (everyone) ---------------------------------------------------------

@studio_view(*ALL)
def prices(request):
    qs = PoolType.objects.filter(active=True)
    formset = PriceFormSet(request.POST or None, queryset=qs)
    if request.method == "POST" and formset.is_valid():
        changed = [f.instance.name for f in formset.forms if f.has_changed()]
        formset.save()
        if changed:
            log(request, "Updated prices: " + ", ".join(changed), reverse("studio:prices"))
        messages.success(request, "Prices saved. They’re live on the website.")
        return redirect("studio:prices")
    return render(request, "studio/prices.html", {"formset": formset})


@studio_view(*ALL)
def details(request):
    site = SiteSettings.load()
    form = SiteDetailsForm(request.POST or None, instance=site)
    if request.method == "POST" and form.is_valid():
        form.save()
        if form.changed_data:
            log(request, "Updated site details: " + ", ".join(form.fields[f].label for f in form.changed_data), reverse("studio:details"))
        messages.success(request, "Details saved. They’re live on the website.")
        return redirect("studio:details")
    return render(request, "studio/details.html", {"form": form})


# --- FAQ, testimonials, clients, areas (everyone) ----------------------------------------------

def _simple_edit(request, model, form_class, pk, template, list_url, noun, title_attr):
    obj = get_object_or_404(model, pk=pk) if pk else None
    form = form_class(request.POST or None, instance=obj)
    if request.method == "POST" and form.is_valid():
        saved = form.save()
        log(request, f"{'Updated' if obj else 'Added'} {noun} “{str(getattr(saved, title_attr))[:60]}”", reverse(list_url))
        messages.success(request, "Saved.")
        return redirect(list_url)
    return render(request, template, {"form": form, "obj": obj, "noun": noun, "list_url": reverse(list_url)})


@studio_view(*ALL)
def faq_list(request):
    return render(request, "studio/faq.html", {"items": FAQ.objects.all()})


@studio_view(*ALL)
def faq_edit(request, pk=None):
    return _simple_edit(request, FAQ, FAQForm, pk, "studio/simple_form.html", "studio:faq", "the FAQ", "question")


@studio_view(*ALL)
def testimonials(request):
    return render(request, "studio/testimonials.html", {"items": Testimonial.objects.select_related("county"), "clients": NamedClient.objects.all()})


@studio_view(*ALL)
def testimonial_edit(request, pk=None):
    return _simple_edit(request, Testimonial, TestimonialForm, pk, "studio/simple_form.html", "studio:testimonials", "the testimonial from", "name")


@studio_view(*ALL)
def client_edit(request, pk=None):
    return _simple_edit(request, NamedClient, NamedClientForm, pk, "studio/simple_form.html", "studio:testimonials", "the client", "name")


# --- Material studio (everyone: the catalogue is content, not leads) ---------------------------

@studio_view(*ALL)
def materials(request):
    options = list(MaterialOption.objects.all())
    layers = [(key, label, [o for o in options if o.layer == key]) for key, label in MaterialOption.LAYERS]
    looks = Look.objects.select_related("finish", "waterline", "coping", "decking", "glow")
    return render(request, "studio/materials.html", {"layers": layers, "looks": looks})


@studio_view(*ALL)
def material_edit(request, pk=None):
    obj = get_object_or_404(MaterialOption, pk=pk) if pk else None
    layer = obj.layer if obj else request.GET.get("layer", "")
    if layer not in dict(MaterialOption.LAYERS):
        return redirect("studio:materials")
    form = MaterialOptionForm(request.POST or None, instance=obj, layer=layer)
    if request.method == "POST" and form.is_valid():
        saved = form.save()
        log(request, f"{'Updated' if obj else 'Added'} {saved.get_layer_display().lower()} “{saved.name}”", reverse("studio:materials"))
        messages.success(request, "Saved. The pool designer shows it now." if saved.active else "Saved. Hidden from the pool designer.")
        return redirect("studio:materials")
    noun = dict(MaterialOption.LAYERS)[layer].lower()
    return render(request, "studio/simple_form.html", {"form": form, "obj": obj, "noun": noun, "list_url": reverse("studio:materials")})


@studio_view(*ALL)
def look_edit(request, pk=None):
    return _simple_edit(request, Look, LookForm, pk, "studio/simple_form.html", "studio:materials", "the look", "name")


@studio_view(*ALL)
def areas(request):
    q = (request.GET.get("q") or "").strip()
    qs = County.objects.annotate(project_count=Count("projects", filter=Q(projects__published=True))).order_by("-published", "-featured", "name")
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(towns__icontains=q))
    return render(request, "studio/areas.html", {"counties": qs, "q": q})


@studio_view(*ALL)
def county_edit(request, pk):
    county = get_object_or_404(County, pk=pk)
    form = CountyForm(request.POST or None, instance=county)
    if request.method == "POST" and form.is_valid():
        form.save()
        log(request, f"Updated the {county.name} county page", reverse("studio:county", args=[pk]))
        messages.success(request, "Saved.")
        return redirect("studio:areas")
    return render(request, "studio/simple_form.html", {"form": form, "obj": county, "noun": f"{county.name}", "list_url": reverse("studio:areas"),
                                                       "heading": county.name})


# --- Team (Owner + dev team) and Account (everyone) --------------------------------------------

def _manageable(request, user) -> bool:
    """Owners manage Editors; the dev team manages Owners and Editors; nobody manages superusers here."""
    if user.is_superuser or user == request.user:
        return False
    groups = set(user.groups.values_list("name", flat=True))
    if request.studio_role == roles.DEV:
        return bool(groups & {"Owner", "Editor"})
    return "Editor" in groups and "Owner" not in groups


@studio_view(*OWNERS)
def team(request):
    form = InviteForm(request.POST or None)
    invite_link = None
    if request.method == "POST" and form.is_valid():
        role = "owner" if request.POST.get("role") == "owner" and request.studio_role == roles.DEV else "editor"
        invite = Invite.objects.create(email=form.cleaned_data["email"], role=role, created_by=request.user)
        invite_link = request.build_absolute_uri(reverse("studio:accept_invite", args=[invite.token]))
        try:
            send_mail(
                "You’re invited to SPBK Studio",
                f"Hello,\n\n{request.user.first_name or 'SPBK'} has invited you to help update the SPBK website.\n\n"
                f"Open this link within 48 hours to set your password:\n{invite_link}\n\n"
                "You’ll also set up 2-step login with an authenticator app on your phone.\n",
                None, [invite.email],
            )
            messages.success(request, f"Invite sent to {invite.email}. You can also share the link below.")
        except Exception:  # mail server down or not set up: the link below still works
            logger.exception("Invite email failed")
            messages.warning(request, "The invite email couldn’t be sent. Share the link below with them instead.")
        log(request, f"Invited {invite.email} as {invite.get_role_display()}")
        form = InviteForm()
    members = User.objects.filter(Q(groups__name__in=["Owner", "Editor"]) | Q(is_superuser=True)).distinct().order_by("-is_active", "first_name")
    rows = [{"user": u, "role": roles.LABELS.get(roles.role_of(u) or "", "Disabled"), "manageable": _manageable(request, u)} for u in members]
    pending = Invite.objects.filter(used_at__isnull=True, created_at__gte=timezone.now() - timedelta(hours=48))
    return render(request, "studio/team.html", {"rows": rows, "form": form, "invite_link": invite_link, "pending": pending,
                                                "can_invite_owner": request.studio_role == roles.DEV})


@studio_view(*OWNERS)
@require_POST
def team_toggle(request, user_pk):
    user = get_object_or_404(User, pk=user_pk)
    if not _manageable(request, user):
        raise PermissionDenied("You can’t change this account.")
    user.is_active = not user.is_active
    user.save(update_fields=["is_active"])
    log(request, f"{'Re-enabled' if user.is_active else 'Disabled'} {user.first_name or user.username}")
    messages.success(request, f"{user.first_name or user.username} {'can sign in again' if user.is_active else 'can no longer sign in'}.")
    return redirect("studio:team")


@studio_view(*ALL)
def account(request):
    form = PasswordChangeForm(request.user, request.POST or None)
    for f in form.fields.values():
        f.widget.attrs["class"] = "box-border w-full min-h-[50px] rounded-[14px] border-2 border-[#C5D6DD] bg-white px-3.5 py-3 text-base"
    if request.method == "POST" and request.POST.get("action") == "password" and form.is_valid():
        form.save()
        update_session_auth_hash(request, form.user)
        messages.success(request, "Password changed.")
        return redirect("studio:account")
    if request.method == "POST" and request.POST.get("action") == "backup_codes":
        request.session["studio_backup_codes"] = _new_backup_codes(request.user)
        log(request, "Made new backup codes")
        return redirect(reverse("studio:backup_codes") + f"?next={reverse('studio:account')}")
    from django_otp.plugins.otp_static.models import StaticToken

    left = StaticToken.objects.filter(device__user=request.user).count()
    return render(request, "studio/account.html", {"form": form, "backup_left": left, "role_label": roles.LABELS[request.studio_role]})


@studio_view(*ALL)
def more(request):
    items = [("prices", "Prices", "tag", "Starting prices and build times"),
             ("details", "Site details", "pin", "Contact, NCA number, rating, warranty"),
             ("faq", "FAQ", "faq", "Questions and answers on the website"),
             ("testimonials", "Testimonials & clients", "quote", "Client quotes and “Built for” names"),
             ("areas", "Areas", "pin", "County pages and “Where we build”"),
             ("materials", "Materials", "swatch", "Finishes, tiles, coping, decks and looks in the pool designer")]
    if request.studio_role in OWNERS:
        items.append(("builder", "Builder settings", "tag", "Dig margin, pump turnover and deck width for lead measurements"))
        items.append(("team", "Team", "users", "Invite or disable Editors"))
    items.append(("account", "Account", "user", "Password and 2-step login"))
    return render(request, "studio/more.html", {"items": items, "bio_links": bio_links() if request.studio_role in OWNERS else None})


def bio_links() -> list[tuple[str, str]]:
    """Links for the TikTok and X bios. The UTM tags let the Leads page show which platform sent each quote."""
    design = settings.SITE_URL + reverse("core:design")
    return [(name, f"{design}?utm_source={source}&utm_medium=bio") for name, source in (("TikTok", "tiktok"), ("X", "x"))]
