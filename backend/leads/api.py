from django.conf import settings
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from designs.models import CODE

from .models import Lead


class LeadSerializer(serializers.ModelSerializer):
    # Honeypot: real visitors never see or fill this field.
    website = serializers.CharField(required=False, allow_blank=True, write_only=True)
    extras = serializers.ListField(
        child=serializers.CharField(max_length=40), required=False, max_length=10
    )

    class Meta:
        model = Lead
        fields = [
            "source", "pool_type", "shape", "size", "extras", "county_text", "page_url",
            "message_text", "utm_source", "utm_medium", "utm_campaign", "website", "design_code",
        ]
        extra_kwargs = {"message_text": {"max_length": 1000}, "design_code": {"max_length": 12}}

    def validate_design_code(self, value):
        if value and not CODE.match(value):
            raise serializers.ValidationError("12 letters and digits.")
        return value

    def validate(self, attrs):
        attrs.pop("website", None)
        return attrs


class LeadRateThrottle(SimpleRateThrottle):
    scope = "leads"

    def get_ident(self, request):
        # The origin only accepts traffic from Cloudflare, so its header is trustworthy there.
        if getattr(settings, "TRUST_CF_CONNECTING_IP", False):
            cf_ip = request.META.get("HTTP_CF_CONNECTING_IP")
            if cf_ip:
                return cf_ip
        return super().get_ident(request)

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class LeadCreateView(APIView):
    throttle_classes = [LeadRateThrottle]

    def post(self, request):
        if request.data.get("website"):
            # Bot filled the honeypot: pretend success, store nothing.
            return Response(status=status.HTTP_204_NO_CONTENT)
        serializer = LeadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_201_CREATED)
