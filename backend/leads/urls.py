from django.urls import path

from .api import LeadCreateView

app_name = "leads"
urlpatterns = [path("api/leads/", LeadCreateView.as_view(), name="create")]
