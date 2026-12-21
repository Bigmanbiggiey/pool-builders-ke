from django.urls import path

from . import views
from .api import DesignCreateView

app_name = "designs"
urlpatterns = [
    path("api/designs/", DesignCreateView.as_view(), name="create"),
    path("d/<str:code>/", views.design_page, name="page"),
]
