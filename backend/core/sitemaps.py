from django.contrib.sitemaps import Sitemap
from django.urls import reverse

from areas.models import County
from catalog.models import PoolType
from portfolio.models import Project


class StaticSitemap(Sitemap):
    changefreq = "weekly"

    def items(self):
        return ["core:home", "core:design", "catalog:cost_guide", "portfolio:list", "core:faq", "core:contact"]

    def location(self, item):
        return reverse(item)


class PoolTypeSitemap(Sitemap):
    def items(self):
        return PoolType.objects.filter(active=True)

    def location(self, obj):
        return reverse("catalog:pool_type", args=[obj.slug])


class ProjectSitemap(Sitemap):
    def items(self):
        return Project.objects.published()


class CountySitemap(Sitemap):
    def items(self):
        return County.objects.filter(published=True)


SITEMAPS = {"static": StaticSitemap, "pools": PoolTypeSitemap, "projects": ProjectSitemap, "areas": CountySitemap}
