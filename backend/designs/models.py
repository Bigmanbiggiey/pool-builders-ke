import re

from django.db import models

CODE = re.compile(r"^[A-Za-z0-9]{12}$")


class PoolDesign(models.Model):
    """A designer pool saved for its own page (/d/<code>/): the share link, the PDF and the lead's
    design. The code is made in the visitor's browser (12 random letters and digits, about 71 bits),
    so WhatsApp and the share sheet can open at once with the link in them. Holds no personal data:
    only the design, as the designer's canonical link query, and its 3D picture."""

    code = models.CharField(max_length=12, unique=True)
    # The design (spec v2) as core.designer reads it: shape=…&size=…&x=…&m=…&d=…&u=…&g=…&c=…
    query = models.CharField(max_length=1200)
    picture = models.ImageField(upload_to="designs/", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.code

    def get_absolute_url(self) -> str:
        return f"/d/{self.code}/"
