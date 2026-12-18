from django.urls import path

from . import views

app_name = "areas"
urlpatterns = [path("swimming-pool-builders/<slug:slug>/", views.county_detail, name="county")]
