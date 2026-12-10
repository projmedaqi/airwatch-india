const capitalAqiRows = document.querySelector("#capital-aqi-rows");
const capitalAqiStatus = document.querySelector("#capital-aqi-status");
const capitalAqiSearch = document.querySelector("#capital-aqi-search");
const refreshCapitalAqi = document.querySelector("#refresh-capital-aqi");
const selectedAqi = document.querySelector("#selected-aqi");
const aqiTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const useLocation = document.querySelector("#use-location");
const nearbyResult = document.querySelector("#nearby-result");
const distanceFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
let nearestCapital = null;
let capitalAqiLoading = true;
let capitalAqi = new Map();
let capitalAqiUnavailable = false;

function aqiBadge(value) {
  if (!Number.isFinite(value)) return document.createTextNode("Unavailable");
  const categories = [
    [50, "Good", "good"],
    [100, "Moderate", "moderate"],
    [150, "Unhealthy for sensitive groups", "sensitive"],
    [200, "Unhealthy", "unhealthy"],
    [300, "Very unhealthy", "very-unhealthy"],
    [Infinity, "Hazardous", "hazardous"],
  ];
  const [, category, level] = categories.find(([limit]) => value <= limit);
  const badge = document.createElement("span");
  badge.className = "aqi-badge";
  badge.dataset.level = level;
  badge.textContent = `${value} · ${category}`;
  return badge;
}

function renderCapitalAqi() {
  const query = capitalAqiSearch.value.trim().toLowerCase();
  const matching = [...capitalAqi.values()].filter(entry =>
    [entry.name, ...entry.regions].some(name => name.toLowerCase().includes(query))
  );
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
  if (!capitalSelect.value) return;
  const label = document.createElement("p");
  label.textContent = "Modeled US AQI";
  selectedAqi.append(label, aqiBadge(capitalAqi.get(capitalSelect.value)?.aqi));
}

function modelTime(time) {
  const timestamp = time ? Date.parse(`${time}+05:30`) : NaN;
  return Number.isFinite(timestamp) ? aqiTime.format(timestamp) : "";
}

function renderNearestAqi() {
  if (!nearestCapital) return;
  const { name, km } = nearestCapital;
  const current = capitalAqi.get(name);
  const time = modelTime(current?.time);
  const location = document.createElement("strong");
  location.textContent = `${name} · ${km < 0.1 ? "<0.1" : distanceFormat.format(km)} km away`;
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

async function findNearestCapital() {
  nearestCapital = null;
  if (!navigator.geolocation) {
    nearbyResult.textContent = "Location is unavailable in this browser. Search by capital or region below.";
    return;
  }

  useLocation.disabled = true;
  nearbyResult.textContent = "Waiting for your location…";
  try {
    const { coords } = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 60000 });
    });
    nearestCapital = nearestCapitalTo(coords, await capitalLocations);
    if (!nearestCapital) throw new Error("No capital locations");
    capitalSelect.value = nearestCapital.name;
    capitalSelect.dispatchEvent(new Event("change"));
    renderNearestAqi();
  } catch (error) {
    nearbyResult.textContent = error.code === 1
      ? "Location permission was denied. You can still search by capital or region below."
      : "Couldn’t determine the nearest capital. Try again or search by capital or region.";
  } finally {
    useLocation.disabled = false;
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
    refreshCapitalAqi.disabled = false;
  }
}

useLocation.addEventListener("click", findNearestCapital);
capitalAqiSearch.addEventListener("input", renderCapitalAqi);
refreshCapitalAqi.addEventListener("click", loadCapitalAqi);
document.addEventListener("airwatch:capital", renderSelectedAqi);
loadCapitalAqi();
