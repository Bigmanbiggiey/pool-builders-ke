from .roles import LABELS, OWNERS, role_of


def studio(request):
    if not request.path.startswith("/studio/"):
        return {}
    role = role_of(request.user) if request.user.is_authenticated else None
    return {"studio_role": role, "studio_role_label": LABELS.get(role or "", ""), "is_owner": role in OWNERS}
