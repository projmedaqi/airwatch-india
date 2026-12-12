"""AirWatch India server and government feed adapter."""
import json
import os
from datetime import date, timedelta
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from math import cos, exp, isfinite, pi
from pathlib import Path
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

PUBLIC = Path(__file__).resolve().parent / "public"
FEED = "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69"
MODELED_AQI_FEED = "https://air-quality-api.open-meteo.com/v1/air-quality"
MODELED_POLLUTANTS = ("pm2_5", "pm10", "nitrogen_dioxide", "ozone", "sulphur_dioxide", "carbon_monoxide")


@lru_cache(maxsize=1)
def get_district_directory():
    return json.loads((PUBLIC / "districts.json").read_text(encoding="utf-8"))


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


def get_modeled_aqi(coordinates, pollutants=()):
    """Return one modeled US AQI observation per requested point."""
    if not coordinates:
        return []
    query = urlencode({
        "latitude": ",".join(str(lat) for lat, _ in coordinates),
        "longitude": ",".join(str(lon) for _, lon in coordinates),
        "current": ",".join(("us_aqi", *pollutants)),
        "timezone": "Asia/Kolkata",
        "forecast_days": 1,
    })
    with build_opener(NoRedirect()).open(f"{MODELED_AQI_FEED}?{query}", timeout=12) as response:
        data = json.load(response)
    if len(coordinates) == 1 and isinstance(data, dict):
        data = [data]
    if not isinstance(data, list) or len(data) != len(coordinates):
        raise ValueError("Invalid modeled AQI response")

    readings = []
    for location in data:
        current = location.get("current") if isinstance(location, dict) else None
        current = current if isinstance(current, dict) else {}
        value = current.get("us_aqi")
        timestamp = current.get("time")
        valid = (
            isinstance(value, (int, float)) and not isinstance(value, bool)
            and isfinite(value) and value >= 0 and isinstance(timestamp, str)
        )
        reading = {"aqi": round(value) if valid else None, "time": timestamp if isinstance(timestamp, str) else None}
        if pollutants:
            reading["pollutants"] = {}
            for name in pollutants:
                concentration = current.get(name)
                if (isinstance(concentration, (int, float)) and not isinstance(concentration, bool)
                        and isfinite(concentration) and concentration >= 0):
                    reading["pollutants"][name] = round(concentration, 1)
        readings.append(reading)
    return readings


def get_capital_aqi():
    capitals = json.loads((PUBLIC / "capitals.json").read_text(encoding="utf-8"))
    values = get_modeled_aqi([city["coordinates"] for city in capitals], MODELED_POLLUTANTS)
    return {
        "source": "Open-Meteo / CAMS", "scale": "US AQI", "timezone": "Asia/Kolkata",
        "capitals": [
            {"name": city["name"], "regions": city["regions"], **value}
            for city, value in zip(capitals, values)
        ],
    }


def get_district_aqi(districts):
    points = [row[3] for row in districts if row[3] is not None]
    values = iter(get_modeled_aqi(points, MODELED_POLLUTANTS))
    return {
        "source": "Open-Meteo / CAMS", "scale": "US AQI", "timezone": "Asia/Kolkata",
        "districts": [
            {"code": code, **(next(values) if point is not None else {"aqi": None, "time": None})}
            for code, _, _, point, _ in districts
        ],
    }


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


def search_places(name):
    query = urlencode({"name": name, "countryCode": "IN", "count": 100, "language": "en"})
    url = f"https://geocoding-api.open-meteo.com/v1/search?{query}"
    with build_opener(NoRedirect()).open(url, timeout=8) as response:
        data = json.load(response)
    places = []
    for row in data.get("results", []):
        if row.get("country_code") != "IN" or not row.get("name"):
            continue
        lat, lon = row.get("latitude"), row.get("longitude")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        if not (6 <= lat <= 38 and 67 <= lon <= 99):
            continue
        regions = dict.fromkeys(row.get(k) for k in ("admin3", "admin2", "admin1"))
        places.append({"name": row["name"], "regions": [r for r in regions if r],
                       "coordinates": [round(lat, 4), round(lon, 4)]})
    return places


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        request = urlsplit(self.path)
        path = request.path
        if path == "/api/places":
            params = parse_qs(request.query)
            if "q" in params:
                name = params["q"][0].strip()
                if not 2 <= len(name) <= 100:
                    return self.reply(400, {"error": "Enter 2 to 100 characters."})
                try:
                    results = search_places(name)
                except (OSError, ValueError):
                    return self.reply(502, {"error": "Place search is unavailable."})
                return self.reply(200, {"places": results}, cdn_cache="public, s-maxage=86400")
            try:
                lat, lon = float(params["lat"][0]), float(params["lon"][0])
                if not (6 <= lat <= 38 and 67 <= lon <= 99):
                    raise ValueError
            except (KeyError, ValueError):
                return self.reply(400, {"error": "Choose a point in the India map area."})
            try:
                reading = get_modeled_aqi([(round(lat, 4), round(lon, 4))], MODELED_POLLUTANTS)[0]
            except (OSError, ValueError):
                return self.reply(502, {"error": "Modeled AQI is unavailable."})
            return self.reply(200, reading, cdn_cache="public, s-maxage=900")
        if path == "/api/district-directory":
            try:
                directory = get_district_directory()
            except (OSError, ValueError):
                return self.reply(502, {"error": "The district directory is unavailable."})
            return self.reply(200, directory, cdn_cache="public, s-maxage=3600")
        if path == "/api/district-aqi":
            return self.serve_district_aqi(request.query)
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

    def serve_district_aqi(self, query):
        states = parse_qs(query).get("state", [])
        if len(states) != 1:
            return self.reply(400, {"error": "Choose a state or union territory."})
        try:
            directory = get_district_directory()
        except (OSError, ValueError):
            return self.reply(502, {"error": "The district directory is unavailable."})
        districts = [row for row in directory["districts"] if row[2] == states[0]]
        if not districts:
            return self.reply(404, {"error": "State or union territory unavailable."})
        try:
            result = get_district_aqi(districts)
        except (OSError, ValueError):
            return self.reply(502, {"error": "The modeled district AQI feed is unavailable."})
        return self.reply(200, result, cdn_cache="public, s-maxage=1800")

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
