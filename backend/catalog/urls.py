from django.urls import path

from . import views

app_name = "catalog"
urlpatterns = [
    path("swimming-pool-cost-kenya/", views.cost_guide, name="cost_guide"),
    path("pools/<slug:slug>/", views.pool_type_detail, name="pool_type"),
]
