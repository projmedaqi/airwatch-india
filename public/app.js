const search = document.querySelector("#search");
const state = document.querySelector("#state");
const pollutant = document.querySelector("#pollutant");
const status = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const rows = document.querySelector("#rows");
const count = document.querySelector("#count");
const reset = document.querySelector("#reset");
const table = document.querySelector("#table-wrap");
const stationCount = document.querySelector("#station-count");
const stateCount = document.querySelector("#state-count");
const pollutantCount = document.querySelector("#pollutant-count");
const numberFormat = new Intl.NumberFormat("en-IN");
const pagination = document.querySelector("#pagination");
const previous = document.querySelector("#previous");
const next = document.querySelector("#next");
const pageSize = 25;
let page = 0;
const sample = [
  { station: "Anand Vihar", city: "Delhi", state: "Delhi", pollutant_id: "PM2.5", average: 86 },
  { station: "Bandra Kurla Complex", city: "Mumbai", state: "Maharashtra", pollutant_id: "PM10", average: 72 },
  { station: "BTM Layout", city: "Bengaluru", state: "Karnataka", pollutant_id: "NO2", average: 24 },
];
const storageKey = "airwatch-india.last-readings";
let readings = [];
let lastSuccess = readSavedReadings();

function readSavedReadings() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Number.isFinite(Date.parse(saved.retrievedAt)) &&
        Array.isArray(saved.readings) && saved.readings.length &&
        saved.readings.every(reading => reading && typeof reading === "object")) {
      return saved;
    }
  } catch {
    // The dashboard still works when browser storage is unavailable.
  }
  return null;
}

function rememberReadings() {
  lastSuccess = { retrievedAt: new Date().toISOString(), readings };
  try {
    localStorage.setItem(storageKey, JSON.stringify(lastSuccess));
  } catch {
    // Keep the last response in memory for the current page.
  }
}

function render() {
  const query = search.value.trim().toLowerCase();
  const matching = readings.filter(reading =>
    [reading.station, reading.city, reading.state].join(" ").toLowerCase().includes(query) &&
    (!state.value || reading.state === state.value) &&
    (!pollutant.value || reading.pollutant_id === pollutant.value)
  );
  stationCount.textContent = numberFormat.format(new Set(matching
    .filter(reading => reading.station)
    .map(reading => JSON.stringify([reading.state, reading.city, reading.station]))).size);
  stateCount.textContent = numberFormat.format(new Set(matching.map(reading => reading.state).filter(Boolean)).size);
  pollutantCount.textContent = numberFormat.format(new Set(matching.map(reading => reading.pollutant_id).filter(Boolean)).size);
  reset.disabled = !(search.value || state.value || pollutant.value);
  table.hidden = matching.length === 0;
  const lastPage = Math.max(0, Math.ceil(matching.length / pageSize) - 1);
  page = Math.min(page, lastPage);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, matching.length);
  count.textContent = matching.length
    ? `Showing ${start + 1}–${end} of ${matching.length} readings`
    : "No matching readings.";
  pagination.hidden = lastPage === 0;
  previous.disabled = page === 0;
  next.disabled = page === lastPage;
  rows.replaceChildren();
  for (const reading of matching.slice(start, end)) {
    const row = rows.insertRow();
    const station = row.insertCell();
    const name = document.createElement("strong");
    name.textContent = reading.station || "Unknown station";
    const location = document.createElement("small");
    location.textContent = [...new Set([reading.city, reading.state].filter(Boolean))].join(", ");
    station.append(name, location);
    for (const value of [reading.pollutant_id, reading.average, reading.last_update]) {
      row.insertCell().textContent = value == null || value === "" || value === "NA" ? "—" : value;
    }
  }
}

function setOptions(select, field, allLabel) {
  const selection = select.value;
  const values = [...new Set(readings.map(reading => reading[field]).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  select.replaceChildren(new Option(allLabel, ""), ...values.map(value => new Option(value, value)));
  if (values.includes(selection)) select.value = selection;
}

function resetPage() {
  page = 0;
  render();
}

async function load() {
  refresh.disabled = true;
  refresh.textContent = "Refreshing…";
  try {
    const response = await fetch("/api/readings");
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload.readings)) throw new Error("Feed unavailable");
    readings = payload.readings;
    if (readings.length) rememberReadings();
    status.dataset.source = readings.length ? "live" : "empty";
    status.textContent = readings.length
      ? "Government feed · Latest readings returned by CPCB"
      : "The government feed returned no readings.";
  } catch {
    if (lastSuccess) {
      readings = lastSuccess.readings;
      status.dataset.source = "saved";
      const retrieved = new Date(lastSuccess.retrievedAt).toLocaleString();
      status.textContent = `Government feed unavailable · Showing saved CPCB readings retrieved ${retrieved}`;
    } else {
      readings = sample;
      status.dataset.source = "sample";
      status.textContent = "Government feed unavailable · Showing illustrative sample data";
    }
  } finally {
    setOptions(state, "state", "All states and territories");
    setOptions(pollutant, "pollutant_id", "All pollutants");
    render();
    const stationSource = {
      live: "Reported pollutant readings from CPCB monitoring stations.",
      empty: "The CPCB station feed returned no readings.",
      saved: "Showing saved CPCB station readings. Browse district pollutants for modeled coverage.",
      sample: "Showing sample station readings. Browse district pollutants for modeled coverage.",
    };
    document.querySelector("#station-source").textContent = stationSource[status.dataset.source];
    document.dispatchEvent(new Event("airwatch:readings"));
    refresh.textContent = "Refresh station feed";
    refresh.disabled = false;
  }
}

reset.addEventListener("click", () => {
  search.value = "";
  state.value = "";
  pollutant.value = "";
  resetPage();
  search.focus();
});
search.addEventListener("input", resetPage);
state.addEventListener("change", resetPage);
pollutant.addEventListener("change", resetPage);
previous.addEventListener("click", () => {
  page -= 1;
  render();
  if (previous.disabled) next.focus();
});
next.addEventListener("click", () => {
  page += 1;
  render();
  if (next.disabled) previous.focus();
});
refresh.addEventListener("click", load);
load();
