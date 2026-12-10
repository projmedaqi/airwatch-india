"""AirWatch India server and government feed adapter."""
import json
import os
from datetime import date, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from math import cos, exp, isfinite, pi
from pathlib import Path
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

PUBLIC = Path(__file__).resolve().parent / "public"
FEED = "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69"
CAPITAL_AQI_FEED = "https://air-quality-api.open-meteo.com/v1/air-quality"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def get_readings(key):
    query = urlencode({"api-key": key, "format": "json", "limit": 1000})
    opener = build_opener(NoRedirect())
    url = f"{FEED}?{query}"
    try:
        with opener.open(url, timeout=12) as response:
            payload = json.load(response)
    except HTTPError as error:
        if error.code not in (502, 504):
            raise
        error.close()
        sleep(0.5)
        with opener.open(url, timeout=12) as response:
            payload = json.load(response)
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ValueError("Invalid government feed")
    fields = ("state", "city", "station", "last_update", "pollutant_id")
    return [
        {**{field: str(row.get(field) or "") for field in fields},
         "average": row.get("avg_value", row.get("pollutant_avg"))}
        for row in payload["records"] if isinstance(row, dict)
    ]


def get_capital_aqi():
    """Fetch the Open-Meteo modeled US AQI for every listed capital."""
    capitals = json.loads((PUBLIC / "capitals.json").read_text(encoding="utf-8"))
    query = urlencode({
        "latitude": ",".join(str(city["coordinates"][0]) for city in capitals),
        "longitude": ",".join(str(city["coordinates"][1]) for city in capitals),
        "current": "us_aqi",
        "timezone": "Asia/Kolkata",
        "forecast_days": 1,
    })
    with build_opener(NoRedirect()).open(f"{CAPITAL_AQI_FEED}?{query}", timeout=12) as response:
        data = json.load(response)
    if not isinstance(data, list) or len(data) != len(capitals):
        raise ValueError("Invalid modeled AQI response")

    readings = []
    for capital, location in zip(capitals, data):
        current = location.get("current") if isinstance(location, dict) else None
        current = current if isinstance(current, dict) else {}
        value = current.get("us_aqi")
        timestamp = current.get("time")
        valid = (
            isinstance(value, (int, float)) and not isinstance(value, bool)
            and isfinite(value) and value >= 0 and isinstance(timestamp, str)
        )
        readings.append({
            "name": capital["name"],
            "regions": capital["regions"],
            "aqi": round(value) if valid else None,
            "time": timestamp if valid else None,
        })
    return {"source": "Open-Meteo / CAMS", "scale": "US AQI", "timezone": "Asia/Kolkata", "capitals": readings}


def demonstration_history():
    """Generate reproducible examples for the demo charts."""
    first_day = date(2025, 6, 1)
    baselines = {"New Delhi": 86, "Mumbai": 44, "Bengaluru": 29}
    cities = {}
    for city, baseline in baselines.items():
        cities[city] = []
        for offset in range(183):
            day = first_day + timedelta(days=offset)
            season = baseline * (0.85 + 0.4 * cos(2 * pi * (day.month - 1) / 12))
            variability = ((offset * 47 + offset * offset * 7) % 39 - 19) * baseline / 60
            spike = baseline * 0.95 if offset % 19 == 0 else 0
            cities[city].append({"date": day.isoformat(), "value": max(5, round(season + variability + spike))})

    return {
        "source": "demonstration",
        "unit": "µg/m³",
        "cities": cities,
        "diwali": [
            {
                "label": f"Example year {index}",
                "values": [
                    round(background + peak * exp(-((hour - peak_hour) / spread) ** 2)
                          + (hour * (13 + index) % 17))
                    for hour in range(25)
                ],
            }
            for index, (background, peak, peak_hour, spread) in enumerate(
                [(55, 310, 12, 4.6), (75, 390, 13, 5.3), (43, 215, 11, 3.4)], start=1
            )
        ],
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/capital-aqi":
            try:
                result = get_capital_aqi()
            except (OSError, ValueError):
                return self.reply(502, {"error": "The modeled AQI feed is unavailable."})
            return self.reply(200, result, cdn_cache="public, s-maxage=900")
        if path == "/api/history":
            return self.reply(200, demonstration_history())
        if path != "/api/readings":
            return super().do_GET()
        key = os.environ.get("DATA_GOV_API_KEY", "").strip()
        if not key:
            return self.reply(503, {"error": "The government feed key is missing."})
        try:
            readings = get_readings(key)
        except HTTPError as exc:
            return self.reply(502, {"error": f"The government feed returned HTTP {exc.code}."})
        except (URLError, TimeoutError, ValueError):
            return self.reply(502, {"error": "The government feed could not be read."})
        self.reply(200, {"readings": readings})

    def reply(self, status, payload, cdn_cache=None):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cdn_cache:
            self.send_header("Vercel-CDN-Cache-Control", cdn_cache)
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "3000"))), Handler) as server:
        server.serve_forever()
