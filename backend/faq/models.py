from django.db import models


class FAQ(models.Model):
    question = models.CharField(max_length=200)
    answer = models.TextField()
    order = models.PositiveSmallIntegerField(default=0)
    show_on_home = models.BooleanField(default=True)
    published = models.BooleanField(
        default=True, help_text="Untick answers SPBK has not confirmed yet."
    )

    class Meta:
        ordering = ["order", "id"]
        verbose_name = "FAQ"
        verbose_name_plural = "FAQs"

    def __str__(self) -> str:
        return self.question
