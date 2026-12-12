const capitalAqiRows = document.querySelector("#capital-aqi-rows");
const capitalAqiStatus = document.querySelector("#capital-aqi-status");
const capitalAqiSearch = document.querySelector("#capital-aqi-search");
const capitalAqiSort = document.querySelector("#capital-aqi-sort");
const refreshCapitalAqi = document.querySelector("#refresh-capital-aqi");
const selectedAqi = document.querySelector("#selected-aqi");
const aqiTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const useLocation = document.querySelector("#use-location");
const heroLocation = document.querySelector("#hero-location");
const heroLocationStatus = document.querySelector("#hero-location-status");
const nearbyResult = document.querySelector("#nearby-result");
const distanceFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
let nearestCapital = null;
let capitalAqiLoading = true;
let capitalAqi = new Map();
let capitalAqiUnavailable = false;

const aqiCategories = [
  [50, "Good", "good"],
  [100, "Moderate", "moderate"],
  [150, "Unhealthy for sensitive groups", "sensitive"],
  [200, "Unhealthy", "unhealthy"],
  [300, "Very unhealthy", "very-unhealthy"],
  [Infinity, "Hazardous", "hazardous"],
];

function aqiCategory(value) {
  return Number.isFinite(value) ? aqiCategories.find(([limit]) => value <= limit) : null;
}

function aqiBadge(value) {
  const categoryInfo = aqiCategory(value);
  if (!categoryInfo) return document.createTextNode("Unavailable");
  const [, category, level] = categoryInfo;
  const badge = document.createElement("span");
  badge.className = "aqi-badge";
  badge.dataset.level = level;
  badge.textContent = `${value} · ${category}`;
  return badge;
}

function compareAqi(mode, firstValue, secondValue, firstName, secondName) {
  if (mode !== "name") {
    const firstAvailable = Number.isFinite(firstValue);
    const secondAvailable = Number.isFinite(secondValue);
    if (firstAvailable !== secondAvailable) return firstAvailable ? -1 : 1;
    if (firstAvailable && firstValue !== secondValue) {
      return mode === "high" ? secondValue - firstValue : firstValue - secondValue;
    }
  }
  return firstName.localeCompare(secondName);
}

function renderCapitalAqi() {
  const query = capitalAqiSearch.value.trim().toLowerCase();
  const matching = [...capitalAqi.values()].filter(entry =>
    [entry.name, ...entry.regions].some(name => name.toLowerCase().includes(query))
  );
  matching.sort((a, b) => compareAqi(capitalAqiSort.value, a.aqi, b.aqi, a.name, b.name));
  capitalAqiRows.replaceChildren();
  for (const entry of matching) {
    const row = capitalAqiRows.insertRow();
    row.insertCell().textContent = entry.name;
    row.insertCell().textContent = entry.regions.join(", ");
    row.insertCell().append(aqiBadge(entry.aqi));
    row.insertCell().textContent = modelTime(entry.time) || "—";
  }
  const available = [...capitalAqi.values()].filter(entry => Number.isFinite(entry.aqi)).length;
  capitalAqiStatus.textContent = capitalAqiUnavailable
    ? available ? "Refresh unavailable. Showing the previous model values with their original times." :
      "The modeled AQI feed is unavailable. Capital names are still listed below."
    : `Model values available for ${available} of ${capitalAqi.size} capital locations.`;
  if (!matching.length) {
    const cell = capitalAqiRows.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = "No matching capitals.";
  }
  renderSelectedAqi();
  renderNearestAqi();
}

function renderSelectedAqi() {
  selectedAqi.replaceChildren();
  if (!capitalSelect.value && !activePlace) return;
  const label = document.createElement("p");
  label.textContent = "Modeled US AQI";
  const value = activePlace ? activePlace.reading?.aqi : capitalAqi.get(capitalSelect.value)?.aqi;
  selectedAqi.append(label, activePlace?.loading ? "Loading AQI…" : aqiBadge(value));
}

function modelTime(time) {
  const timestamp = time ? Date.parse(`${time}+05:30`) : NaN;
  return Number.isFinite(timestamp) ? aqiTime.format(timestamp) : "";
}

function formatCapitalDistance(km) {
  return km < 0.1 ? "<0.1" : distanceFormat.format(km);
}

function renderNearestAqi() {
  if (!nearestCapital) return;
  const { name, km } = nearestCapital;
  const current = capitalAqi.get(name);
  const time = modelTime(current?.time);
  const location = document.createElement("strong");
  location.textContent = `${name} · ${formatCapitalDistance(km)} km away`;
  const reading = document.createElement("span");
  reading.append("Modeled US AQI: ", capitalAqiLoading ? "Loading…" : aqiBadge(current?.aqi));
  if (!capitalAqiLoading && time) reading.append(` · ${time} IST`);
  nearbyResult.replaceChildren(location, reading);
}

function nearestCapitalTo(coords, cities) {
  const radians = degrees => degrees * Math.PI / 180;
  const latitude = radians(coords.latitude);
  const longitude = radians(coords.longitude);
  let nearest = null;
  for (const city of cities) {
    const [cityLat, cityLon] = city.coordinates.map(radians);
    const a = Math.sin((cityLat - latitude) / 2) ** 2 +
      Math.cos(latitude) * Math.cos(cityLat) * Math.sin((cityLon - longitude) / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (!nearest || km < nearest.km) nearest = { name: city.name, km };
  }
  return nearest;
}

async function findNearestCapital(event) {
  const fromHero = event.currentTarget === heroLocation;
  function showLocationStatus(text) {
    nearbyResult.textContent = text;
    if (fromHero) heroLocationStatus.textContent = text;
  }
  nearestCapital = null;
  heroLocationStatus.textContent = "";
  if (!navigator.geolocation) {
    showLocationStatus("Location is unavailable in this browser. Choose a capital manually.");
    return;
  }

  useLocation.disabled = true;
  heroLocation.disabled = true;
  showLocationStatus("Waiting for your location…");
  try {
    const { coords } = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 60000 });
    });
    nearestCapital = nearestCapitalTo(coords, await capitalLocations);
    if (!nearestCapital) throw new Error("No capital locations");
    capitalSelect.value = nearestCapital.name;
    capitalSelect.dispatchEvent(new Event("change"));
    if (fromHero) {
      const { name, km } = nearestCapital;
      heroLocationStatus.textContent = `Nearest listed capital · ${name} · ${formatCapitalDistance(km)} km`;
    }
    renderNearestAqi();
  } catch (error) {
    showLocationStatus(error.code === 1
      ? "Location permission was denied. You can still choose a capital manually."
      : "Couldn’t determine the nearest capital. Try again or choose one manually.");
  } finally {
    useLocation.disabled = false;
    heroLocation.disabled = false;
  }
}

async function loadCapitalAqi() {
  capitalAqiLoading = true;
  refreshCapitalAqi.disabled = true;
  renderNearestAqi();
  capitalAqiStatus.textContent = "Loading capital AQI…";
  try {
    const response = await fetch("/api/capital-aqi");
    if (!response.ok) throw new Error("Modeled AQI feed unavailable");
    const { capitals } = await response.json();
    capitalAqi = new Map(capitals.sort((a, b) => a.name.localeCompare(b.name)).map(city => [city.name, city]));
    capitalAqiUnavailable = false;
  } catch {
    capitalAqiUnavailable = true;
    if (!capitalAqi.size) {
      try {
        const cities = await capitalLocations;
        capitalAqi = new Map(cities.map(city => [city.name, city]));
      } catch {
        // Leave the status message visible if the local city list is unavailable.
      }
    }
  } finally {
    capitalAqiLoading = false;
    renderCapitalAqi();
    renderAtmosphere();
    refreshCapitalAqi.disabled = false;
  }
}

const atmosphere = document.querySelector("#air-atmosphere");
const atmosphereCapital = document.querySelector("#atmosphere-capital");
const atmosphereScore = document.querySelector("#atmosphere-score");
const atmosphereBands = document.querySelector("#atmosphere-bands");
const atmosphereCategory = document.querySelector("#atmosphere-category");
const atmosphereTime = document.querySelector("#atmosphere-time");
const advice = {
  good: "Enjoy your usual outdoor activities.",
  moderate: "If you’re sensitive to air pollution, consider taking breaks outdoors.",
  sensitive: "Sensitive groups should limit prolonged outdoor exercise.",
  unhealthy: "Reduce strenuous outdoor activity, especially if you have heart or lung disease.",
  "very-unhealthy": "Avoid strenuous outdoor activity. Sensitive groups should stay indoors.",
  hazardous: "Avoid outdoor activity and keep indoor air as clean as possible."
};
const pollutantFields = [
  ["pm2_5","PM2.5"], ["pm10","PM10"], ["ozone","O₃"],
  ["nitrogen_dioxide","NO₂"], ["sulphur_dioxide","SO₂"], ["carbon_monoxide","CO"]
];

function renderAtmosphere() {
  const name = activePlace?.name || capitalSelect.value;
  atmosphereCapital.value = capitalSelect.value;
  const reading = activePlace ? activePlace.reading : capitalAqi.get(name);
  const subtitle = document.querySelector("#place-region");
  subtitle.hidden = !activePlace;
  if (activePlace) {
    const [lat,lon] = activePlace.coordinates;
    subtitle.textContent = [...activePlace.regions, lat+"° N", lon+"° E"].join(" · ");
    if (!activePlace.loading) {
      const retry = document.createElement("button");
      retry.className = "secondary";
      retry.textContent = "Refresh AQI";
      retry.onclick = () => choosePlace(activePlace, false);
      subtitle.append(" ",retry);
    }
  }
  const category = aqiCategory(reading?.aqi);
  const time = modelTime(reading?.time);
  const level = category?.[2];
  atmosphere.dataset.severity = level ?? "unknown";
  document.querySelector("#city-name").textContent = name || "India";
  document.querySelector("#advice").textContent = advice[level] || "";
  const pollutants = document.querySelector("#pollutants");
  pollutants.replaceChildren();
  for (const [key, label] of pollutantFields) {
    const tile = document.createElement("div");
    const term = document.createElement("dt");
    const value = document.createElement("dd");
    term.textContent = label;
    value.textContent = reading?.pollutants?.[key] ?? "—";
    tile.append(term, value);
    pollutants.append(tile);
  }
  atmosphereBands.hidden = !category;
  if (category) {
    const index = aqiCategories.indexOf(category);
    const low = index ? aqiCategories[index-1][0] : 0;
    const high = Math.min(category[0], 500);
    const fraction = Math.min(1, (reading.aqi-low)/(high-low));
    atmosphereBands.style.setProperty("--position", (index+fraction)*100/6+"%");
  }
  atmosphereScore.textContent = category ? reading.aqi : "—";
  atmosphereCategory.textContent = category?.[1] ??
    ((activePlace ? activePlace.loading : capitalAqiLoading) ? "Loading AQI…" : name ? "AQI unavailable" : "Choose a place");
  atmosphereTime.textContent = time ?
    `${!activePlace && capitalAqiUnavailable ? "Last available model" : "Model time"} · ${time} IST` : "";
}

capitalLocations.then(cities => {
  atmosphereCapital.replaceChildren(new Option("Capitals", ""),
    ...cities.map(city => new Option(city.name, city.name)));
  atmosphereCapital.disabled = false;
  renderAtmosphere();
}).catch(() => {
  atmosphereCapital.replaceChildren(new Option("Capitals unavailable", ""));
  renderAtmosphere();
});

atmosphereCapital.addEventListener("change", () => {
  capitalSelect.value = atmosphereCapital.value;
  capitalSelect.dispatchEvent(new Event("change"));
});
useLocation.addEventListener("click", findNearestCapital);
heroLocation.addEventListener("click", findNearestCapital);
capitalAqiSearch.addEventListener("input", renderCapitalAqi);
capitalAqiSort.addEventListener("change", renderCapitalAqi);
refreshCapitalAqi.addEventListener("click", loadCapitalAqi);
document.addEventListener("airwatch:capital", () => {
  heroLocationStatus.textContent = "";
  renderSelectedAqi();
  renderAtmosphere();
});
loadCapitalAqi();
