from .models import ChangeLog


def log(request, summary: str, url: str = "") -> None:
    ChangeLog.objects.create(user=request.user if request.user.is_authenticated else None, summary=summary[:200], url=url[:200])
