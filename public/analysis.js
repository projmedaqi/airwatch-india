const cityReadings = document.querySelector("#capital-readings");
const analysisStatus = document.querySelector("#analysis-status");
const analysisGrid = document.querySelector("#analysis-grid");
const exportHistory = document.querySelector("#export-history");
const trend = document.querySelector("#trend");
const calendar = document.querySelector("#calendar");
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
let series = [];
let currentCity = "";
let seriesSource = "";
let demoHistory;
let demoError = false;

function cityKey(value) {
  const name = (value || "").replace(/ \((summer|winter)\)$/, "").trim().toLowerCase();
  const aliases = { "new delhi": "delhi", bangalore: "bengaluru", bombay: "mumbai", "sri vijaya puram": "port blair" };
  return aliases[name] || name;
}

function validValue(value) {
  return value !== null && String(value ?? "").trim() !== "" &&
    Number.isFinite(Number(value)) && Number(value) >= 0;
}

function reportedDate(timestamp) {
  const iso = timestamp.match(/^(\d{4}-\d{2}-\d{2})(?:\b|T)/);
  if (iso) return iso[1];
  const local = timestamp.match(/^(\d{2})[-/](\d{2})[-/](\d{4})\b/);
  return local ? `${local[3]}-${local[2]}-${local[1]}` : "";
}

function aggregateDays(cityRows) {
  const days = new Map();
  for (const row of cityRows) {
    if (row.pollutant_id !== "PM2.5" || !validValue(row.average)) continue;
    const date = reportedDate(row.last_update || "");
    if (!date || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) continue;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(Number(row.average));
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, values]) => ({
      date,
      value: Math.round(10 * values.reduce((sum, value) => sum + value, 0) / values.length) / 10,
    }));
}

const dayMs = 86400000;
const dailyColor = "#255bd7";
const monthlyColor = "#192b4a";
const indiaColor = "#a24b18";
const whoColor = "#13785c";
const diwaliColors = [dailyColor, "#cf3542", "#aa6700"];
const festival = document.querySelector("#diwali-trend");
const festivalCard = document.querySelector("#diwali-card");
const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
let estimate = null;
let monthlySeries = [];

function monthlyAverages(points) {
  const months = new Map();
  for (const point of points) {
    const month = point.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(point);
  }
  return [...months].map(([month, days]) => ({
    month,
    date: (Date.parse(days[0].date) + Date.parse(days.at(-1).date)) / 2,
    value: Math.round(10 * days.reduce((sum, day) => sum + day.value, 0) / days.length) / 10,
    count: days.length,
    monthDays: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate(),
  }));
}

function chartAxes(canvas, maximum, domain) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#43546c";
  const left = 39, right = width - 12, top = 24, bottom = height - 30;
  const x = point => domain[1] === domain[0] ? (left + right) / 2 :
    left + (point - domain[0]) * (right - left) / (domain[1] - domain[0]);
  const y = point => bottom - point * (bottom - top) / maximum;
  function line(x1, y1, x2, y2, color, dash = []) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillText("PM2.5 · µg/m³", left, 14);
  for (let tick = 0; tick <= 4; tick++) {
    const value = maximum * tick / 4;
    line(left, y(value), right, y(value), "#dbe4f0");
    ctx.fillText(value, 2, y(value) + 4);
  }
  function label(value, text) {
    const position = Math.min(right - ctx.measureText(text).width, Math.max(left, x(value) - ctx.measureText(text).width / 2));
    ctx.fillText(text, position, height - 10);
  }
  function plot(points, color, stroke, dot, maxGap = Infinity) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke;
    points.forEach((point, i) => {
      const method = i && point.x - points[i - 1].x <= maxGap ? "lineTo" : "moveTo";
      ctx[method](x(point.x), y(point.y));
    });
    ctx.stroke();
    ctx.fillStyle = color;
    if (!dot) return;
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(x(point.x), y(point.y), dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return { x, y, left, right, top, bottom, width, line, label, plot };
}

function drawTrend() {
  if (!series.length) return;
  const start = Date.parse(series[0].date);
  const end = Date.parse(series.at(-1).date) + (estimate === null ? 0 : dayMs);
  const maximum = Math.ceil(Math.max(60, estimate || 0, ...series.map(point => point.value)) / 40) * 40;
  const axes = chartAxes(trend, maximum, [start, end]);
  if (!axes) return;
  const { x, y, left, right, width, line, label, plot } = axes;
  const ticks = start === end ? 1 : width < 470 ? 3 : 6;
  for (let tick = 0; tick < ticks; tick++) {
    const date = ticks === 1 ? start : start + (end - start) * tick / (ticks - 1);
    label(date, end - start > 45 * dayMs ? shortMonth.format(date) : dayLabel.format(date));
  }
  line(left, y(60), right, y(60), indiaColor, [8, 3]);
  line(left, y(15), right, y(15), whoColor, [3, 4]);
  plot(series.map(point => ({ x: Date.parse(point.date), y: point.value })), dailyColor, 1.5, series.length <= 45 ? 2.2 : 0, dayMs);
  plot(monthlySeries.map(point => ({ x: point.date, y: point.value })), monthlyColor, 2.5, 4, 60 * dayMs);
  if (estimate !== null) {
    const last = series.at(-1);
    line(x(Date.parse(last.date)), y(last.value), x(end), y(estimate), "#a24b18", [4, 3]);
  }
  trend.setAttribute("aria-label", `${currentCity} daily and monthly PM2.5. Monthly values and coverage are listed below.`);
}

function showMonthlyValues() {
  const list = document.querySelector("#monthly-values");
  list.replaceChildren(...monthlySeries.map(point => {
    const item = document.createElement("li");
    item.textContent = `${monthLabel.format(point.date)} · ${point.value} µg/m³ · ${point.count} of ${point.monthDays} days`;
    return item;
  }));
}

function festivalTime(index) {
  return `${String((12 + index) % 24).padStart(2, "0")}:00`;
}

function drawFestival() {
  const comparisons = demoHistory?.diwali;
  if (!comparisons?.length) return;
  const maximum = Math.ceil(Math.max(...comparisons.flatMap(item => item.values)) / 100) * 100;
  const axes = chartAxes(festival, maximum, [0, 24]);
  if (!axes) return;
  for (let i = 0; i <= 24; i += axes.width < 430 ? 6 : 3) axes.label(i, festivalTime(i));
  axes.line(axes.x(12), axes.top, axes.x(12), axes.bottom, "#8e9ba2", [4, 4]);
  comparisons.forEach((item, i) => axes.plot(
    item.values.map((value, hour) => ({ x: hour, y: value })), diwaliColors[i], 2, 2.25
  ));
}

function showFestival() {
  const comparisons = demoHistory?.diwali;
  if (!comparisons?.length) return;
  const legend = document.querySelector("#diwali-legend");
  const table = document.querySelector("#diwali-values");
  const columns = table.createTHead().insertRow();
  for (const label of ["Time (IST)", ...comparisons.map(item => item.label)]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    columns.append(cell);
  }
  for (const [i, item] of comparisons.entries()) {
    const label = document.createElement("li");
    const swatch = document.createElement("i");
    swatch.style.background = diwaliColors[i];
    label.append(swatch, item.label);
    legend.append(label);
  }
  const body = table.createTBody();
  for (let hour = 0; hour <= 24; hour++) {
    const row = body.insertRow();
    row.insertCell().textContent = hour === 24 ? "12:00 (next day)" : festivalTime(hour);
    for (const item of comparisons) row.insertCell().textContent = item.values[hour];
  }
  festivalCard.hidden = false;
  drawFestival();
}

const chartResize = new ResizeObserver(() => {
  drawTrend();
  drawFestival();
});
chartResize.observe(trend);
chartResize.observe(festival);

function drawCalendar(points) {
  const latest = new Date(points.at(-1).date);
  const year = latest.getUTCFullYear();
  const month = latest.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const prefix = start.toISOString().slice(0, 7);
  const byDay = new Map(points.map(point => [point.date, point.value]));
  const values = points.filter(point => point.date.startsWith(prefix)).map(point => point.value);
  const low = Math.min(...values), high = Math.max(...values);
  document.querySelector("#calendar-month").textContent = monthLabel.format(start);
  calendar.replaceChildren();
  for (const weekday of weekdays) {
    const label = document.createElement("span");
    label.className = "weekday";
    label.textContent = weekday;
    calendar.append(label);
  }
  for (let i = 0; i < (start.getUTCDay() + 6) % 7; i++) calendar.append(document.createElement("span"));
  for (let day = 1; day <= days; day++) {
    const date = `${prefix}-${String(day).padStart(2, "0")}`;
    const value = byDay.get(date);
    const cell = document.createElement("div");
    cell.className = "calendar-cell";
    cell.textContent = day;
    cell.title = `${dayLabel.format(Date.parse(date))} · ${value === undefined ? "No reading" : `${value} µg/m³`}`;
    cell.setAttribute("aria-label", cell.title);
    if (value !== undefined) {
      cell.dataset.level = Math.round(3 * (value - low) / Math.max(1, high - low));
      const measurement = document.createElement("small");
      measurement.textContent = value;
      cell.append(measurement);
    }
    calendar.append(cell);
  }
}

function updateAnalysis() {
  currentCity = capitalSelect.value;
  const key = cityKey(currentCity);
  const source = status.dataset.source;
  const nearby = currentCity ? readings.filter(row => cityKey(row.city) === key) : [];
  cityReadings.replaceChildren();
  if (currentCity) {
    const label = document.createElement("p");
    label.className = "city-feed";
    label.textContent = source === "sample" ? "Sample station data" :
      source === "saved" ? "Saved CPCB readings" : "CPCB station readings";
    const values = document.createElement("dl");
    const types = [...new Set(nearby.filter(row => validValue(row.average)).map(row => row.pollutant_id))];
    for (const type of types) {
      const valuesForType = nearby.filter(row => row.pollutant_id === type && validValue(row.average));
      const valuesOnly = valuesForType.map(row => Number(row.average));
      const low = Math.min(...valuesOnly), high = Math.max(...valuesOnly);
      const card = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = type;
      const value = document.createElement("dd");
      value.textContent = low === high ? low : `${low}–${high}`;
      card.append(term, value);
      values.append(card);
    }
    cityReadings.append(label);
    if (types.length) cityReadings.append(values);
    else {
      const empty = document.createElement("p");
      empty.textContent = source === "loading" ? "Checking for station readings…" : "No numeric station readings for this city in the current feed.";
      cityReadings.append(empty);
    }
  }
  seriesSource = source === "sample" ? "Demonstration" : source === "saved" ? "Saved CPCB feed" : "CPCB feed";
  series = source === "sample" ? demoHistory?.cities[currentCity] || [] : aggregateDays(nearby);
  analysisGrid.hidden = !series.length;
  exportHistory.disabled = !series.length;
  if (!series.length) {
    analysisStatus.textContent = activePlace ? "Historical trends are unavailable for this location." : !currentCity ? "Select a capital to explore the trend." :
      source === "sample" && !demoHistory && !demoError ? "Loading demonstration history…" :
      `${currentCity} · No daily PM2.5 history available.`;
    return;
  }
  analysisStatus.textContent = `${currentCity} · ${seriesSource} · Daily PM2.5 in µg/m³`;
  estimate = source === "sample" && series.length >= 3 ?
    Math.round(series.slice(-3).reduce((sum, point) => sum + point.value, 0) / 3) : null;
  document.querySelector("#trend-caption").textContent = estimate === null
    ? "Daily mean of PM2.5 values available in the current feed."
    : `Demo next-day estimate: ${estimate} µg/m³ (dashed line, three-day moving average).`;
  monthlySeries = monthlyAverages(series);
  showMonthlyValues();
  drawTrend();
  drawCalendar(series);
}

document.addEventListener("airwatch:capital", updateAnalysis);
document.addEventListener("airwatch:readings", updateAnalysis);
exportHistory.addEventListener("click", () => {
  const csv = ["Date,City,PM2.5 (µg/m³),Source",
    ...series.map(point => `${point.date},"${currentCity}",${point.value},"${seriesSource}"`)].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "airwatch-pm25.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
fetch("/api/history")
  .then(response => {
    if (!response.ok) throw new Error("Demonstration history unavailable");
    return response.json();
  })
  .then(payload => {
    demoHistory = payload;
    showFestival();
  })
  .catch(() => { demoError = true; })
  .finally(updateAnalysis);
