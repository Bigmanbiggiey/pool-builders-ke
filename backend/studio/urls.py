from django.urls import path

from . import views, views_auth

app_name = "studio"
urlpatterns = [
    # Sign-in
    path("login/", views_auth.login_view, name="login"),
    path("login/code/", views_auth.verify_view, name="verify"),
    path("login/setup/", views_auth.setup_2fa_view, name="setup_2fa"),
    path("login/backup-codes/", views_auth.backup_codes_view, name="backup_codes"),
    path("logout/", views_auth.logout_view, name="logout"),
    path("invite/<str:token>/", views_auth.accept_invite_view, name="accept_invite"),
    # Studio
    path("", views.home, name="home"),
    path("leads/", views.leads, name="leads"),
    path("leads/export.csv", views.leads_export, name="leads_export"),
    path("leads/<int:pk>/", views.lead_detail, name="lead"),
    path("projects/", views.projects, name="projects"),
    path("projects/new/", views.project_basics, name="project_new"),
    path("projects/<int:pk>/basics/", views.project_basics, name="project_basics"),
    path("projects/<int:pk>/photos/", views.project_photos, name="project_photos"),
    path("projects/<int:pk>/photos/upload/", views.photo_upload, name="photo_upload"),
    path("projects/<int:pk>/photos/<int:photo_pk>/", views.photo_action, name="photo_action"),
    path("projects/<int:pk>/publish/", views.project_publish, name="project_publish"),
    path("projects/<int:pk>/unpublish/", views.project_unpublish, name="project_unpublish"),
    path("projects/<int:pk>/delete/", views.project_delete, name="project_delete"),
    path("prices/", views.prices, name="prices"),
    path("details/", views.details, name="details"),
    path("faq/", views.faq_list, name="faq"),
    path("faq/new/", views.faq_edit, name="faq_new"),
    path("faq/<int:pk>/", views.faq_edit, name="faq_edit"),
    path("testimonials/", views.testimonials, name="testimonials"),
    path("testimonials/new/", views.testimonial_edit, name="testimonial_new"),
    path("testimonials/<int:pk>/", views.testimonial_edit, name="testimonial_edit"),
    path("clients/new/", views.client_edit, name="client_new"),
    path("clients/<int:pk>/", views.client_edit, name="client_edit"),
    path("materials/", views.materials, name="materials"),
    path("materials/new/", views.material_edit, name="material_new"),
    path("materials/<int:pk>/", views.material_edit, name="material_edit"),
    path("materials/looks/new/", views.look_edit, name="look_new"),
    path("materials/looks/<int:pk>/", views.look_edit, name="look_edit"),
    path("areas/", views.areas, name="areas"),
    path("areas/<int:pk>/", views.county_edit, name="county"),
    path("team/", views.team, name="team"),
    path("team/<int:user_pk>/toggle/", views.team_toggle, name="team_toggle"),
    path("account/", views.account, name="account"),
    path("more/", views.more, name="more"),
]
