"""Ad-hoc live integration check (hits real OSRM/Nominatim/Open-Meteo)."""
import os
import django
from datetime import datetime, timedelta, timezone

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from routing.services import analysis_service  # noqa: E402

dep = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=2)
result = analysis_service.analyze(
    origin_text="Los Angeles, CA",
    destination_text="Las Vegas, NV",
    departure_dt=dep,
    load_weight_lb=35000,
    interval_miles=50,
)

print("origin:", result["origin"]["label"][:40])
print("destination:", result["destination"]["label"][:40])
print("routes:", len(result["routes"]))
print("weather_available:", result["weather_data_available"])
for r in result["routes"]:
    s = r["statistics"]
    n = len(r["checkpoints"])
    print(
        f"  {r['name']}: {s['total_distance_mi']}mi dur={s['total_duration_s']/3600:.1f}h "
        f"cps={n} severe={s['miles_severe']} high={s['miles_high']} "
        f"avg={s['average_risk']} max={s['max_risk']} rank={r['rank']} rec={r['is_recommended']}"
    )
cp = result["routes"][0]["checkpoints"][1]
print("sample checkpoint:", cp["distance_from_origin_mi"], "mi", cp["lat"], cp["lon"])
print("  arrival:", cp["arrival_time"])
print("  weather:", {k: cp["weather"].get(k) for k in ("available","wind_mph","rain_in_hr","snow_in_hr","final_risk")})
print("  forecast_matrix len:", len(cp["forecast_matrix"]))
print("RECOMMENDATION:", result["recommendation"]["headline"])
print("WHY:", result["recommendation"]["explanation"])
