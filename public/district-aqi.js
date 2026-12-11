const districtState = document.querySelector("#district-state");
const districtSearch = document.querySelector("#district-search");
const districtSort = document.querySelector("#district-sort");
const districtRefresh = document.querySelector("#district-refresh");
const districtStatus = document.querySelector("#district-status");
const districtTable = document.querySelector("#district-table");
const districtRows = document.querySelector("#district-rows");
const districtPollutants = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone", "sulphur_dioxide", "carbon_monoxide"];
let districtDirectory = [];
let districtValues = new Map();
let districtRequest;
let districtMessage = "";

function renderDistricts() {
  const state = districtState.value;
  const query = districtSearch.value.trim().toLocaleLowerCase();
  const towns = districtDirectory.filter(row => row[2] === state);
  const matching = towns.filter(row => row[1].toLocaleLowerCase().includes(query));
  matching.sort((a, b) =>
    compareAqi(districtSort.value, districtValues.get(a[0])?.aqi, districtValues.get(b[0])?.aqi, a[1], b[1])
  );
  districtRows.replaceChildren();
  districtTable.hidden = !state;
  const available = towns.filter(([code]) => Number.isFinite(districtValues.get(code)?.aqi)).length;
  districtStatus.textContent = districtMessage ||
    `Modeled AQI available for ${available} of ${towns.length} districts. Showing ${matching.length}.`;
  for (const [code, name, region, point, origin] of matching) {
    const row = districtRows.insertRow();
    const value = districtValues.get(code);
    const nameCell = row.insertCell();
    nameCell.textContent = name;
    if (origin === "GeoNames locality") {
      const detail = document.createElement("small");
      detail.textContent = "Modeled at a locality";
      nameCell.append(detail);
    }
    row.insertCell().textContent = region;
    if (point) row.insertCell().append(aqiBadge(value?.aqi));
    else row.insertCell().textContent = "No mapped point";
    for (const key of districtPollutants) {
      row.insertCell().textContent = value?.pollutants?.[key] ?? "—";
    }
    row.insertCell().textContent = modelTime(value?.time) || "—";
  }
  if (!matching.length && state) {
    const cell = districtRows.insertRow().insertCell();
    cell.colSpan = 10;
    cell.textContent = "No matching districts.";
  }
}

async function refreshDistricts() {
  districtRequest?.abort();
  const state = districtState.value;
  districtValues = new Map();
  districtSearch.disabled = !state;
  districtSort.disabled = !state;
  districtRefresh.disabled = true;
  districtMessage = state ? `Loading modeled AQI for ${state}…` : "Choose a state or territory to see its districts.";
  renderDistricts();
  if (!state) return;

  const request = new AbortController();
  districtRequest = request;
  try {
    const response = await fetch(`/api/district-aqi?${new URLSearchParams({ state })}`, { signal: request.signal });
    if (!response.ok) throw new Error("District AQI unavailable");
    const { districts } = await response.json();
    if (request.signal.aborted) return;
    districtValues = new Map(districts.map(value => [value.code, value]));
    districtMessage = "";
  } catch {
    if (request.signal.aborted) return;
    districtMessage = "Modeled AQI is unavailable right now. The district names remain available below.";
  } finally {
    if (!request.signal.aborted) {
      districtRefresh.disabled = false;
      renderDistricts();
    }
  }
}

async function openDistrictDirectory() {
  try {
    const response = await fetch("/api/district-directory");
    if (!response.ok) throw new Error("District directory unavailable");
    ({ districts: districtDirectory } = await response.json());
    const states = [...new Set(districtDirectory.map(row => row[2]))];
    districtState.append(...states.map(state => new Option(state, state)));
    districtState.disabled = false;
    districtStatus.textContent = `${districtDirectory.length} districts across ${states.length} states and territories. Choose a region to see readings.`;
  } catch {
    districtStatus.textContent = "The district directory is unavailable right now.";
  }
}

districtState.addEventListener("change", () => {
  districtSearch.value = "";
  refreshDistricts();
});
districtSearch.addEventListener("input", renderDistricts);
districtSort.addEventListener("change", renderDistricts);
districtRefresh.addEventListener("click", refreshDistricts);
openDistrictDirectory();
