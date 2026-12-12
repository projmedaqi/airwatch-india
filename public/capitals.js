let activePlace = null;
const capitalMap = document.querySelector("#capital-map");
const capitalSelect = document.querySelector("#capital-select");
const capitalDetails = document.querySelector("#capital-details");
const capitalLabel = document.querySelector("#map-label");

function position(element, capital) {
  element.style.left = `${capital.x}%`;
  element.style.top = `${capital.y}%`;
}

function addStreetMap(capitals, selectCapital) {
  if (!window.L) return null;
  const element = document.querySelector("#street-map");
  const reset = document.querySelector("#reset-map");
  const bounds = [[6.5, 67], [36.5, 98.5]];
  const map = L.map(element, {
    scrollWheelZoom: false,
    minZoom: 2,
    zoomSnap: 0.5,
    attributionControl: true,
  });
  map.attributionControl.setPrefix(false);

  function fitIndia() {
    map.fitBounds(bounds, { padding: [16, 16], animate: false });
  }
  fitIndia();
  reset.addEventListener("click", fitIndia);

  let active = false;
  let abandoned = false;
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    maxZoom: 19,
  });
  const timeout = setTimeout(() => {
    abandoned = true;
    map.remove();
  }, 8000);
  tiles.once("tileload", () => {
    if (abandoned) return;
    clearTimeout(timeout);
    active = true;
    element.classList.add("map-ready");
    element.inert = false;
    element.removeAttribute("aria-hidden");
    capitalMap.inert = true;
    capitalMap.setAttribute("aria-hidden", "true");
    reset.hidden = false;
    document.querySelector("#outline-credit").hidden = true;
    document.querySelector("#street-credit").hidden = false;
  });
  tiles.addTo(map);

  const markers = new Map();
  const majorCities = new Set(["New Delhi", "Mumbai", "Kolkata", "Chennai", "Bengaluru", "Hyderabad"]);
  for (const capital of capitals) {
    const marker = L.marker(capital.coordinates, {
      title: capital.name,
      keyboard: false, // The city selector supplies the keyboard path.
      icon: L.divIcon({ className: "street-pin", iconSize: [20, 26], iconAnchor: [10, 24], tooltipAnchor: [9, -16] }),
    }).addTo(map);
    const tooltip = document.createElement("span");
    tooltip.textContent = capital.name;
    marker.bindTooltip(tooltip, { permanent: majorCities.has(capital.name), direction: "right", className: "capital-tooltip" });
    marker.on("click", () => selectCapital(capital.name));
    const pin = marker.getElement();
    pin.setAttribute("role", "button");
    pin.setAttribute("aria-label", capital.name);
    pin.setAttribute("aria-pressed", "false");
    markers.set(capital.name, marker);
  }

  let pointMarker;
  map.on("click", ({latlng}) => {
    const {lat, lng} = latlng;
    if (lat < 6 || lat > 38 || lng < 67 || lng > 99) {
      L.popup().setLatLng(latlng).setContent("Choose a point in the India map area.").openOn(map);
      return;
    }
    choosePlace({name:"Map location", regions:[], coordinates:[lat, lng].map(n=>+n.toFixed(4))}, false);
  });
  let selected;
  return (name, pan) => {
    if (abandoned) return;
    if (selected) {
      selected.getElement().setAttribute("aria-pressed", "false");
      selected.setZIndexOffset(0);
    }
    if (pointMarker) pointMarker.remove();
    if (activePlace) {
      const label = document.createElement("span");
      label.textContent = activePlace.name;
      pointMarker = L.circleMarker(activePlace.coordinates, {radius:8, color:"white", fillColor:"#1263bd", fillOpacity:1})
        .addTo(map).bindTooltip(label, {permanent:true, direction:"top"});
      if (pan) map.setView(activePlace.coordinates, 9);
    }
    selected = markers.get(name);
    if (selected) {
      selected.getElement().setAttribute("aria-pressed", "true");
      selected.setZIndexOffset(1000);
      if (active && pan) map.panTo(selected.getLatLng());
    }
  };
}

const capitalLocations = fetch("/capitals.json").then(async response => {
  if (!response.ok) throw new Error("Capital locations unavailable");
  return (await response.json()).sort((a, b) => a.name.localeCompare(b.name));
});

async function showCapitals() {
  const capitals = await capitalLocations;
  const markers = new Map();

  const selectStreetCapital = addStreetMap(capitals, selectCapital);

  const point = document.createElement("span");
  point.className = "place-dot";
  point.hidden = true;
  capitalMap.append(point);
  document.addEventListener("airwatch:place", event => selectCapital("", event.detail.pan, event.detail.place));

  function selectCapital(name, pan = false, place = null) {
    activePlace = place;
    point.hidden = !place;
    const capital = capitals.find(entry => entry.name === name);
    const previous = markers.get(capitalSelect.dataset.selected);
    if (previous) previous.setAttribute("aria-pressed", "false");
    capitalSelect.value = name;
    capitalSelect.dataset.selected = name;
    selectStreetCapital?.(name, pan);
    capitalLabel.hidden = !capital;
    capitalDetails.replaceChildren();
    if (place) {
      const [lat,lon] = place.coordinates;
      const location = {x:(lon-64)*100/37.05, y:(38-lat)*100/33.33};
      position(point, location);
      position(capitalLabel, location);
      capitalLabel.hidden = false;
      capitalLabel.classList.toggle("align-left",location.x>60);
      capitalLabel.textContent = place.name;
      const heading = document.createElement("h3");
      heading.textContent = place.name;
      const detail = document.createElement("p");
      detail.textContent = [...place.regions, lat+"° N", lon+"° E"].join(" · ");
      const link = document.createElement("a");
      link.href = "#page-title";
      link.textContent = "View air quality and pollutants";
      capitalDetails.append(heading,detail,link);
      document.dispatchEvent(new Event("airwatch:capital"));
      return;
    }
    if (!capital) {
      document.dispatchEvent(new Event("airwatch:capital"));
      return;
    }

    markers.get(name).setAttribute("aria-pressed", "true");
    capitalLabel.textContent = name;
    position(capitalLabel, capital);
    capitalLabel.classList.toggle("align-left", capital.x > 68);

    const heading = document.createElement("h3");
    heading.textContent = name;
    const region = document.createElement("p");
    region.textContent = capital.regions.join(", ");
    if (name === "New Delhi") region.textContent = "National capital · Delhi";
    const link = document.createElement("a");
    link.href = "#readings-title";
    link.textContent = "Find readings near this capital";
    link.addEventListener("click", () => {
      const search = document.querySelector("#search");
      document.querySelector("#state").value = "";
      document.querySelector("#pollutant").value = "";
      search.value = (name === "New Delhi" ? "Delhi" : name).replace(/ \((summer|winter)\)$/, "");
      search.dispatchEvent(new Event("input"));
    });
    capitalDetails.append(heading, region, link);
    document.dispatchEvent(new Event("airwatch:capital"));
  }

  for (const capital of capitals) {
    capitalSelect.add(new Option(capital.name, capital.name));
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "map-marker";
    marker.title = capital.name;
    marker.tabIndex = -1; // The capital selector provides keyboard access to every marker.
    marker.setAttribute("aria-label", capital.name);
    marker.setAttribute("aria-pressed", "false");
    position(marker, capital);
    marker.addEventListener("click", () => selectCapital(capital.name));
    capitalMap.append(marker);
    markers.set(capital.name, marker);
  }
  capitalSelect.addEventListener("change", () => selectCapital(capitalSelect.value, true));
  selectCapital("New Delhi");
}

const capitalsReady = showCapitals().catch(() => {
  capitalSelect.disabled = true;
  document.querySelector("#map-error").hidden = false;
});
