""""Hidden on your site": what the public site hides because a fact is still empty."""

from dataclasses import dataclass

from django.urls import reverse

from catalog.models import PoolType
from core.models import SiteSettings
from faq.models import FAQ
from portfolio.models import Project


@dataclass
class Item:
    title: str
    effect: str
    action: str
    url: str


def hidden_items() -> list[Item]:
    site = SiteSettings.load()
    items: list[Item] = []
    if not site.nca_reg_no:
        items.append(Item("NCA registration number", "The “Why trust SPBK” section is hidden.", "Add", reverse("studio:details")))
    no_price = PoolType.objects.filter(active=True, price_from_kes__isnull=True, price_on_request=False).count()
    if no_price:
        noun = "pool type" if no_price == 1 else "pool types"
        items.append(Item(f"Prices for {no_price} {noun}", "Cards say “Free quote” instead of a starting price.", "Add", reverse("studio:prices")))
    if not Project.objects.filter(published=True).exists():
        items.append(Item("No finished pools yet", "Home shows TikTok videos instead of your projects.", "Add", reverse("studio:project_new")))
    if not (site.google_rating and site.google_review_count and site.google_profile_url):
        items.append(Item("Google rating", "No review score is shown.", "Add", reverse("studio:details")))
    if not site.warranty_years:
        items.append(Item("Warranty", "No warranty is shown in the trust section.", "Add", reverse("studio:details")))
    if not site.email:
        items.append(Item("Business email", "No email in the footer or on the contact page.", "Add", reverse("studio:details")))
    drafts = FAQ.objects.filter(published=False).count()
    if drafts:
        noun = "answer is a draft" if drafts == 1 else "answers are drafts"
        items.append(Item(f"{drafts} FAQ {noun}", "Those questions don’t appear on the site.", "Review", reverse("studio:faq")))
    return items
