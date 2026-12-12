const placeForm = document.querySelector("#place-form");
const placeInput = document.querySelector("#place-query");
const placeMenu = document.querySelector("#place-menu");
const placeStatus = document.querySelector("#place-status");
const placeResults = document.querySelector("#place-results");
let lookup;
let pointRequest;

function hidePlaces() {
  lookup?.abort();
  placeMenu.hidden = true;
}

async function choosePlace(entry, pan = true) {
  hidePlaces();
  pointRequest?.abort();
  await capitalsReady;
  const place = {...entry, loading:true, reading:null};
  document.dispatchEvent(new CustomEvent("airwatch:place", {detail:{place,pan}}));
  if (activePlace !== place) return;
  const [lat,lon] = place.coordinates;
  pointRequest = new AbortController();
  try {
    const response = await fetch("/api/places?"+new URLSearchParams({lat,lon}), {signal:pointRequest.signal});
    if (response.ok) place.reading = await response.json();
  } catch {
    // A missing model reading must never reuse the previously selected AQI.
  } finally {
    place.loading = false;
    if (activePlace === place) {
      renderAtmosphere();
      renderSelectedAqi();
    }
  }
}

function normalizePlace(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
}

function showResults(places, offline) {
  placeResults.replaceChildren();
  placeStatus.textContent = offline ? "Online search unavailable. Showing matching capitals and mapped districts." :
    places.length ? "Select a location" : "No matches. Try another spelling or enter coordinates.";
  if (!places.length && offline) placeStatus.textContent += " No local matches.";
  for (const place of places) {
    const button = document.createElement("button");
    const description = document.createElement("small");
    button.textContent = place.name;
    description.textContent = [...place.regions,place.coordinates.join(", ")].join(" · ");
    button.append(description);
    button.onclick = () => {
      hidePlaces();
      placeInput.value = "";
      if (place.capital) {
        capitalSelect.value = place.name;
        capitalSelect.dispatchEvent(new Event("change"));
      } else choosePlace(place);
      placeInput.focus({preventScroll:true});
    };
    placeResults.append(button);
  }
}

placeForm.addEventListener("submit", async event => {
  event.preventDefault();
  hidePlaces();
  const raw = placeInput.value.trim();
  const parts = raw.split(",").map(s=>s.trim());
  placeResults.replaceChildren();
  placeMenu.hidden = false;
  if (parts.length===2 && parts.every(n=>n && Number.isFinite(Number(n)))) {
    const [lat,lon] = parts.map(Number);
    if (lat<6 || lat>38 || lon<67 || lon>99) {
      placeStatus.textContent = "Enter latitude, longitude in the India map area.";
      return;
    }
    placeInput.value = "";
    choosePlace({name:"Map location", regions:[],coordinates:[lat,lon].map(n=>+n.toFixed(4))});
    return;
  }
  const [name,...regions] = parts;
  if (name.length<2 || name.length>100) {
    placeStatus.textContent = "Enter a place name of 2 to 100 characters.";
    return;
  }
  placeStatus.textContent = "Searching India…";
  const request = lookup = new AbortController();
  const matches = p => regions.every(r=>normalizePlace(p.regions.join(" ")).includes(normalizePlace(r)));
  const term = normalizePlace(name);
  const capitals = await capitalLocations.catch(()=>[]);
  if (request.signal.aborted) return;
  const local = capitals.map(c=>({...c,capital:true})).concat(
    districtDirectory.filter(row=>row[3]).map(([,name,state,coordinates])=>({name,regions:["District",state],coordinates}))
  ).filter(p=>normalizePlace(p.name).startsWith(term) && matches(p));
  let online = [], offline = false;
  try {
    const response = await fetch("/api/places?"+new URLSearchParams({q:name}),{signal:request.signal});
    if (!response.ok) throw Error();
    online = (await response.json()).places.filter(matches);
  } catch {
    offline = true;
  }
  if (request.signal.aborted) return;
  const all = [...local.filter(p=>p.capital),...online,...local.filter(p=>!p.capital)];
  const seen = new Set();
  const unique = all.filter(p=>{
    const key = normalizePlace(p.name)+p.coordinates.map(n=>n.toFixed(3)).join(",");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = p => Number(normalizePlace(p.name)!==term);
  showResults(unique.sort((a,b)=>rank(a)-rank(b)),offline);
});
placeInput.addEventListener("input", hidePlaces);
document.addEventListener("click", e=>{
  if (!e.target.closest(".place-search")) hidePlaces();
});
document.addEventListener("keydown", e=>{
  if (e.key==="Escape" && !placeMenu.hidden) {
    hidePlaces();
    placeInput.focus();
  }
});
