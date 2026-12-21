import re

from django import forms
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password

from areas.models import County
from catalog.models import Look, MaterialOption, PoolType
from core.models import SiteSettings
from faq.models import FAQ
from portfolio.models import NamedClient, Project, Testimonial

INPUT = ("box-border w-full min-h-[50px] rounded-[14px] border-2 border-[#C5D6DD] bg-white px-3.5 py-3 "
         "text-base text-ink focus:border-water focus:outline-none")
CHECK = "size-5 accent-[#0F6FB8]"


class StyledForm:
    """Gives every widget the Studio input look, and phone-friendly keyboards."""

    numeric_fields: tuple[str, ...] = ()
    decimal_fields: tuple[str, ...] = ()

    def style(self):
        for name, field in self.fields.items():
            w = field.widget
            if isinstance(w, (forms.CheckboxInput,)):
                w.attrs.setdefault("class", CHECK)
                continue
            if isinstance(w, forms.RadioSelect):
                w.attrs.setdefault("class", "sr-only")  # the label is the visible button
                continue
            w.attrs.setdefault("class", INPUT)
            if name in self.numeric_fields:
                w.attrs.setdefault("inputmode", "numeric")
            if name in self.decimal_fields:
                w.attrs.setdefault("inputmode", "decimal")
            if isinstance(w, forms.Textarea):
                w.attrs.setdefault("rows", 4)


class KesField(forms.CharField):
    """Accepts "2,500,000", "KSh 2 500 000" or "2500000"; stores an integer."""

    def to_python(self, value):
        value = super().to_python(value)
        digits = re.sub(r"\D", "", value or "")
        if not digits:
            return None
        if len(digits) > 12:
            raise forms.ValidationError("That number is too long.")
        return int(digits)

    def prepare_value(self, value):
        if isinstance(value, int):
            return f"{value:,}"
        return value


# --- Projects ---------------------------------------------------------------------------

class ProjectBasicsForm(StyledForm, forms.ModelForm):
    numeric_fields = ("weeks_on_site",)
    decimal_fields = ("length_m", "width_m")

    class Meta:
        model = Project
        fields = ["title", "county", "pool_type", "length_m", "width_m", "weeks_on_site"]
        labels = {
            "title": "Name of the project",
            "length_m": "Length (m)",
            "width_m": "Width (m)",
            "weeks_on_site": "Weeks on site",
        }
        help_texts = {
            "title": "Shown as the title on the website, e.g. “Karen family pool”.",
            "weeks_on_site": "From first dig to fill. Shown as “9 weeks on site”.",
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["county"].queryset = County.objects.order_by("name")
        self.fields["county"].empty_label = "Choose a county…"
        self.fields["pool_type"].queryset = PoolType.objects.filter(active=True)
        self.fields["pool_type"].empty_label = None
        self.fields["pool_type"].widget = forms.RadioSelect(choices=self.fields["pool_type"].choices)
        self.fields["title"].widget.attrs["placeholder"] = "e.g. Karen family pool"
        self.style()


class ProjectPublishForm(StyledForm, forms.ModelForm):
    class Meta:
        model = Project
        fields = ["story", "tiktok_url", "featured"]
        labels = {"story": "The story (optional)", "tiktok_url": "TikTok video of this build (optional)",
                  "featured": "Show on the home page"}
        help_texts = {"story": "Two or three sentences is plenty.", "featured": "Featured projects appear first."}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["story"].widget.attrs["placeholder"] = "What the client wanted, anything special about the site, how it turned out."
        self.fields["tiktok_url"].widget.attrs["placeholder"] = "Paste the TikTok link"
        self.style()

    def clean_tiktok_url(self):
        url = self.cleaned_data["tiktok_url"]
        if url and "tiktok.com" not in url:
            raise forms.ValidationError("Paste a link from tiktok.com.")
        return url


class PhotoUploadForm(forms.Form):
    photo = forms.ImageField()


# --- Prices -------------------------------------------------------------------------------

class PoolTypePriceForm(StyledForm, forms.ModelForm):
    price_from_kes = KesField(label="Starting price", required=False)

    class Meta:
        model = PoolType
        fields = ["price_from_kes", "price_on_request", "build_time", "typical_size"]
        labels = {"price_on_request": "Show “On request” instead of a price", "build_time": "Build time", "typical_size": "Typical size"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["price_from_kes"].widget.attrs.update(placeholder="e.g. 2,500,000", inputmode="numeric", autocomplete="off")
        self.fields["build_time"].widget.attrs["placeholder"] = "e.g. about 8 weeks"
        self.fields["typical_size"].widget.attrs["placeholder"] = "e.g. 8 × 4 m"
        for name in ("build_time", "typical_size"):
            self.fields[name].help_text = ""  # the placeholder already shows the example
        self.style()


PriceFormSet = forms.modelformset_factory(PoolType, form=PoolTypePriceForm, extra=0)


# --- Site details ---------------------------------------------------------------------------

class SiteDetailsForm(StyledForm, forms.ModelForm):
    numeric_fields = ("google_review_count", "warranty_years")
    decimal_fields = ("google_rating",)
    site_visit = forms.ChoiceField(
        label="Is the first site visit free?", required=False, widget=forms.RadioSelect,
        choices=[("", "Not decided"), ("yes", "Yes, free"), ("no", "No, it’s charged")],
    )

    class Meta:
        model = SiteSettings
        fields = ["phone_display", "whatsapp_number", "email", "address", "hours", "nca_reg_no",
                  "google_rating", "google_review_count", "google_profile_url", "warranty_years", "warranty_note"]
        labels = {"phone_display": "Phone (as shown)", "whatsapp_number": "WhatsApp number (international)",
                  "email": "Email", "address": "Office address", "hours": "Opening hours",
                  "google_rating": "Google rating", "google_review_count": "No. of reviews",
                  "google_profile_url": "Link to your Google profile", "warranty_years": "Structural warranty (years)",
                  "warranty_note": "Warranty note (optional)"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        v = self.instance.site_visit_is_free
        self.fields["site_visit"].initial = "" if v is None else ("yes" if v else "no")
        self.fields["whatsapp_number"].widget.attrs["inputmode"] = "numeric"
        self.fields["phone_display"].widget.attrs["inputmode"] = "tel"
        placeholders = {"email": "e.g. info@poolbuilders.co.ke", "address": "Street, area, town", "hours": "e.g. Mon–Sat 8am–6pm",
                        "nca_reg_no": "As on your NCA certificate", "google_rating": "e.g. 4.8", "google_review_count": "e.g. 37",
                        "google_profile_url": "Paste the link", "warranty_years": "e.g. 10"}
        for k, p in placeholders.items():
            self.fields[k].widget.attrs["placeholder"] = p
        self.style()

    def clean_whatsapp_number(self):
        digits = re.sub(r"\D", "", self.cleaned_data["whatsapp_number"])
        if digits.startswith("0") and len(digits) == 10:
            digits = "254" + digits[1:]
        if not re.fullmatch(r"2547\d{8}|2541\d{8}", digits):
            raise forms.ValidationError("Use a Kenyan mobile number, e.g. 0714 855 296.")
        return digits

    def clean_google_rating(self):
        r = self.cleaned_data["google_rating"]
        if r is not None and not (1 <= r <= 5):
            raise forms.ValidationError("A Google rating is between 1 and 5.")
        return r

    def clean(self):
        data = super().clean()
        rating, count, url = data.get("google_rating"), data.get("google_review_count"), data.get("google_profile_url")
        if any([rating, count, url]) and not all([rating, count, url]):
            self.add_error("google_profile_url", "Fill in the rating, the number of reviews and the link together, so visitors can check it.")
        return data

    def save(self, commit=True):
        obj = super().save(commit=False)
        visit = self.cleaned_data.get("site_visit")
        obj.site_visit_is_free = None if not visit else visit == "yes"
        if commit:
            obj.save()
        return obj


# --- Content ---------------------------------------------------------------------------------

class FAQForm(StyledForm, forms.ModelForm):
    class Meta:
        model = FAQ
        fields = ["question", "answer", "show_on_home", "published"]
        labels = {"show_on_home": "Also show on the home page", "published": "Published on the website"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.style()

    def clean(self):
        data = super().clean()
        if data.get("published") and "DRAFT" in (data.get("answer") or ""):
            self.add_error("answer", "Replace the draft text with the real answer before publishing.")
        return data


class TestimonialForm(StyledForm, forms.ModelForm):
    class Meta:
        model = Testimonial
        fields = ["name", "county", "pool_type", "quote", "video_url", "consent_given", "published"]
        labels = {"consent_given": "The client agreed to be quoted on the website", "published": "Published on the website",
                  "video_url": "Video link (optional)"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["county"].queryset = County.objects.order_by("name")
        self.style()

    def clean(self):
        data = super().clean()
        if data.get("published") and not data.get("consent_given"):
            self.add_error("consent_given", "You need the client’s agreement before a quote can be published.")
        return data


class NamedClientForm(StyledForm, forms.ModelForm):
    class Meta:
        model = NamedClient
        fields = ["name", "permission_given", "order"]
        labels = {"permission_given": "The client agreed to be named on the website", "order": "Order"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.style()


class CountyForm(StyledForm, forms.ModelForm):
    class Meta:
        model = County
        fields = ["towns", "intro", "featured", "published"]
        labels = {"towns": "Name on the chip (e.g. “Diani”)", "intro": "Intro for the county page",
                  "featured": "Show in “Where we build” on the home page", "published": "Give this county its own page"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.style()

    def clean(self):
        data = super().clean()
        if data.get("published") and not (data.get("intro") or "").strip() and not self.instance.projects.filter(published=True).exists():
            self.add_error("published", "Write an intro (or publish a project here) first. An empty county page looks thin to Google and to visitors.")
        return data


# --- Team ------------------------------------------------------------------------------------

class InviteForm(StyledForm, forms.Form):
    email = forms.EmailField(label="Their email")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["email"].widget.attrs["placeholder"] = "name@example.com"
        self.style()

    def clean_email(self):
        email = self.cleaned_data["email"].lower()
        if User.objects.filter(username__iexact=email).exists():
            raise forms.ValidationError("Someone with this email already has an account.")
        return email


class AcceptInviteForm(StyledForm, forms.Form):
    first_name = forms.CharField(label="Your first name", max_length=60)
    password1 = forms.CharField(label="Choose a password", widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
                                help_text="At least 10 characters. A short sentence works well.")
    password2 = forms.CharField(label="Type it again", widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}))

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.style()

    def clean(self):
        data = super().clean()
        p1, p2 = data.get("password1"), data.get("password2")
        if p1 and p2 and p1 != p2:
            self.add_error("password2", "The two passwords don’t match.")
        elif p1:
            try:
                validate_password(p1)
            except forms.ValidationError as e:
                self.add_error("password1", e)
        return data


class CodeForm(forms.Form):
    code = forms.CharField(max_length=16, widget=forms.TextInput(attrs={
        "inputmode": "numeric", "autocomplete": "one-time-code", "autofocus": True, "placeholder": "••••••"}))
    trust = forms.BooleanField(required=False, label="Trust this phone for 30 days")


# --- Material studio ----------------------------------------------------------------------

class ColourInput(forms.TextInput):
    input_type = "color"


class MaterialOptionForm(StyledForm, forms.ModelForm):
    class Meta:
        model = MaterialOption
        fields = ["name", "line", "colour", "water", "pattern", "order", "active", "key"]
        widgets = {"colour": ColourInput(), "water": ColourInput()}
        help_texts = {"key": "Short id for share links, e.g. coral-stone. Fixed once saved."}

    def __init__(self, *args, layer: str = "", **kwargs):
        super().__init__(*args, **kwargs)
        self.layer = self.instance.layer if self.instance.pk else layer
        if self.instance.pk:
            self.fields.pop("key")  # links already shared use it
        if self.layer != "finish":
            self.fields.pop("water")
        self.style()
        for name in ("colour", "water"):
            if name in self.fields:
                self.fields[name].widget.attrs["class"] = "h-12 w-24 cursor-pointer rounded-xl border-2 border-[#C5D6DD] bg-white p-1"

    def clean_key(self):
        key = self.cleaned_data["key"]
        if MaterialOption.objects.filter(layer=self.layer, key=key).exists():
            raise forms.ValidationError("That id is taken in this list.")
        return key

    def clean(self):
        data = super().clean()
        if self.layer == "finish" and not data.get("water"):
            self.add_error("water", "Pick the colour the water takes over this finish.")
        return data

    def save(self, commit=True):
        self.instance.layer = self.layer
        return super().save(commit)


class LookForm(StyledForm, forms.ModelForm):
    class Meta:
        model = Look
        fields = ["name", "line", "finish", "waterline", "coping", "decking", "glow", "dusk", "order", "active", "key"]
        help_texts = {"key": "Short id, e.g. diani. Fixed once saved."}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.fields.pop("key")
        self.style()



# --- Builder settings (Owner) -------------------------------------------------------------

class BuilderSettingsForm(StyledForm, forms.ModelForm):
    decimal_fields = ("extra_dig_margin", "turnover_hours", "deck_width")

    class Meta:
        from .models import BuilderSettings

        model = BuilderSettings
        fields = ["extra_dig_margin", "turnover_hours", "deck_width"]

    LIMITS = {"extra_dig_margin": (0, 2), "turnover_hours": (1, 24), "deck_width": (0.3, 6)}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.style()

    def clean(self):
        data = super().clean()
        for name, (lo, hi) in self.LIMITS.items():
            v = data.get(name)
            if v is not None and not lo <= v <= hi:
                self.add_error(name, f"Between {lo:g} and {hi:g}.")
        return data


# --- Files on a lead (Owner) ---------------------------------------------------------------

class LeadFileForm(forms.Form):
    file = forms.FileField()
