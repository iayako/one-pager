import { api } from "./admin-api.js?v=1";

const $ = (id) => document.getElementById(id);
const form = $("stats-filter");
const period = $("stats-period");
const dates = $("stats-dates");
const number = new Intl.NumberFormat("ru-RU");
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
const loginUrl = "./admin.html?view=stats";

function formatDate(date) {
  return date.split("-").reverse().join(".");
}

function formatRange(from, to) {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

function setStatus(message, error = false) {
  const status = $("calc-stats-status");
  status.textContent = message;
  status.classList.toggle("lead-form__status--error", error);
}

function renderBreakdown(stats) {
  for (const group of ["auctions", "ages", "engines"]) {
    const rows = stats[group].map(({ label, count }) => {
      const share = count / stats.total;
      const row = document.createElement("li");
      row.className = "admin-stats__row";
      const name = document.createElement("span");
      name.textContent = label;
      const value = document.createElement("strong");
      value.className = "admin-stats__count";
      value.textContent = `${number.format(count)} · ${percent.format(share)}`;
      const bar = document.createElement("div");
      bar.className = "admin-stats__bar";
      bar.setAttribute("aria-hidden", "true");
      const fill = document.createElement("span");
      fill.style.width = `${share * 100}%`;
      bar.append(fill);
      row.append(name, value, bar);
      return row;
    });
    $(`calc-stats-${group}`).replaceChildren(...rows);
  }
}

function renderTrend({ unit, points }) {
  const max = Math.max(1, ...points.map(({ count }) => count));
  $("stats-chart-max").textContent = number.format(max);
  $("stats-trend-unit").textContent = { day: "По дням", week: "По неделям", month: "По месяцам", year: "По годам" }[unit];

  const bars = [];
  const rows = [];
  for (const { from, to, count } of points) {
    const label = formatRange(from, to);
    const column = document.createElement("div");
    column.className = "admin-stats__column";
    column.title = `${label} · ${number.format(count)}`;
    const bar = document.createElement("span");
    bar.style.height = `${(count / max) * 100}%`;
    column.append(bar);
    bars.push(column);

    const row = document.createElement("tr");
    row.insertCell().textContent = label;
    row.insertCell().textContent = number.format(count);
    rows.push(row);
  }
  $("stats-trend-plot").replaceChildren(...bars);
  $("stats-trend-table").replaceChildren(...rows);

  const tickCount = Math.min(points.length, 4);
  const ticks = Array.from({ length: tickCount }, (_, index) => {
    const pointIndex = Math.round(index * (points.length - 1) / Math.max(tickCount - 1, 1));
    const point = points[pointIndex];
    const tick = document.createElement("span");
    tick.textContent = unit === "year" ? point.from.slice(0, 4) : formatDate(point.from).slice(0, 5);
    tick.style.left = `clamp(1rem, ${(pointIndex + 0.5) * 100 / points.length}%, calc(100% - 1rem))`;
    return tick;
  });
  $("stats-trend-axis").replaceChildren(...ticks);
}

function renderStats(stats) {
  $("calc-stats-total").textContent = number.format(stats.total);
  $("calc-stats-period").textContent = stats.range.from ? formatRange(stats.range.from, stats.range.to) : "За всё время";
  $("calc-stats-empty").hidden = stats.total > 0;
  $("calc-stats-trend").hidden = stats.total === 0;
  $("calc-stats-breakdown").hidden = stats.total === 0;
  if (stats.total > 0) {
    renderTrend(stats.trend);
    renderBreakdown(stats);
  }
  $("calc-stats-content").hidden = false;
}

async function loadStats() {
  const apply = $("stats-apply");
  if (apply.disabled) return;
  const query = new URLSearchParams(new FormData(form));
  apply.disabled = true;
  $("calc-stats-content").hidden = true;
  setStatus("Загрузка…");
  try {
    const response = await api(`./api/admin_calculation_stats.php?${query}`);
    renderStats(response.stats);
    setStatus("");
  } catch (error) {
    if (error.status === 401) {
      location.replace(loginUrl);
    } else {
      setStatus(error.message, true);
    }
  } finally {
    apply.disabled = false;
  }
}

function toggleDates() {
  dates.disabled = period.value !== "custom";
  dates.hidden = dates.disabled;
}

async function bootStats() {
  try {
    const session = await api("./api/admin_session.php");
    if (!session.authenticated) {
      location.replace(loginUrl);
      return;
    }
    toggleDates();
    $("stats-workspace").hidden = false;
    $("stats-logout").hidden = false;
    await loadStats();
  } catch (error) {
    setStatus(error.message, true);
  }
}

period.addEventListener("change", toggleDates);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  loadStats();
});
$("stats-logout").addEventListener("click", async () => {
  try {
    await api("./api/admin_logout.php", { method: "POST", body: "{}" });
    $("stats-workspace").hidden = true;
    location.replace("./admin.html");
  } catch (error) {
    setStatus(error.message, true);
  }
});
window.addEventListener("pagehide", () => {
  $("stats-workspace").hidden = true;
  $("stats-logout").hidden = true;
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) bootStats();
});
bootStats();
