"""Request validation for the RouteGuard AI API."""

from rest_framework import serializers

LB_PER_KG = 2.2046226218


class AnalyzeRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=300)
    destination = serializers.CharField(max_length=300)
    departure_datetime = serializers.DateTimeField()
    load_weight = serializers.FloatField(min_value=0.0001)
    load_unit = serializers.ChoiceField(choices=["lb", "kg"], default="lb")
    sampling_interval_miles = serializers.ChoiceField(
        choices=[10, 25, 50], default=25
    )
    # Fast mode (mid-trip reroute): compute a single best route instead of 3
    # alternatives, so the result returns in one OSRM call + a smaller weather fetch.
    fast = serializers.BooleanField(default=False)

    def validate_load_weight(self, value):
        if value <= 0:
            raise serializers.ValidationError("Load weight must be a positive number.")
        return value

    @property
    def load_weight_lb(self):
        data = self.validated_data
        weight = data["load_weight"]
        if data["load_unit"] == "kg":
            return weight * LB_PER_KG
        return weight


class ForecastRequestSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    departure_datetime = serializers.DateTimeField()
    hours = serializers.IntegerField(min_value=0, max_value=48, default=0)
