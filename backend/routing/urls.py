from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("geocode/autocomplete/", views.autocomplete_view, name="autocomplete"),
    path("routes/analyze/", views.analyze_routes, name="analyze-routes"),
    path("poi/", views.poi_nearby, name="poi-nearby"),
    path("weather/forecast/", views.weather_forecast, name="weather-forecast"),
]
