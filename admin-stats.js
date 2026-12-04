import { api } from "./admin-api.js?v=1";

const $ = (id) => document.getElementById(id);
const form = $("stats-filter");
const period = $("stats-period");
const dates = $("stats-dates");
const number = new Intl.NumberFormat("ru-RU");
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
const changePercent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });
const loginUrl = "./admin.html?view=stats";
let activeRequest = null;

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

function renderBars(id, items, total) {
  const rows = items.map(({ label, count }) => {
    const share = total ? count / total : 0;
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
    fill.hidden = count === 0;
    bar.append(fill);
    row.append(name, value, bar);
    return row;
  });
  $(id).replaceChildren(...rows);
}

function renderTrend({ unit, points }, compared) {
  const max = Math.max(1, ...points.flatMap(({ count, previousCount }) => [count, previousCount ?? 0]));
  $("stats-chart-max").textContent = number.format(max);
  $("stats-trend-unit").textContent = { day: "По дням", week: "По неделям", month: "По месяцам", year: "По годам" }[unit];
  $("stats-previous-legend").hidden = !compared;
  $("stats-previous-column").hidden = !compared;

  const bars = [];
  const rows = [];
  for (const { from, to, count, previousCount } of points) {
    const label = formatRange(from, to);
    const column = document.createElement("div");
    column.className = "admin-stats__column";
    column.title = `${label} · ${number.format(count)}` + (compared ? ` · ранее ${number.format(previousCount)}` : "");
    for (const [index, value] of (compared ? [count, previousCount] : [count]).entries()) {
      const bar = document.createElement("span");
      bar.classList.toggle("broker-report__previous-bar", index === 1);
      bar.style.height = `${(value / max) * 100}%`;
      column.append(bar);
    }
    bars.push(column);

    const row = document.createElement("tr");
    row.insertCell().textContent = label;
    row.insertCell().textContent = number.format(count);
    if (compared) row.insertCell().textContent = number.format(previousCount);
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

function renderMetric(id, value, prior, { unit = "", sample = null, compared = false, showDelta = true } = {}) {
  $(id).textContent = value === null ? "—" : `${number.format(value)}${unit}`;
  const notes = [];
  if (sample !== null) notes.push(`Цены в журнале: ${number.format(sample.count)} из ${number.format(sample.total)}`);
  if (compared && prior !== null && value !== null) {
    const delta = showDelta && prior > 0 ? ` · ${changePercent.format((value - prior) / prior)}` : "";
    notes.push(`Ранее ${number.format(prior)}${unit}${delta}`);
  }
  if (value === null && sample === null) notes.push("Данных нет");
  $(`${id}-note`).textContent = notes.join(" · ");
}

function renderSegments(segments, filters, total) {
  const age = $("stats-age");
  const engine = $("stats-engine");
  const rows = segments.map((segment) => {
    const row = document.createElement("tr");
    const label = [age, engine].map((select) => (
      Array.from(select.options).find((option) => option.value === segment[select.name])?.textContent
    )).filter(Boolean).join(" · ");
    const button = document.createElement("button");
    button.className = "broker-report__segment-select";
    button.type = "button";
    button.disabled = filters.get("age") === segment.age && filters.get("engine") === segment.engine;
    button.textContent = label;
    button.setAttribute("aria-label", `${button.disabled ? "Выбран сегмент" : "Выбрать сегмент"} · ${label}`);
    button.addEventListener("click", () => {
      age.value = segment.age;
      engine.value = segment.engine;
      loadStats();
      form.scrollIntoView({ block: "start" });
    });
    const name = document.createElement("th");
    name.scope = "row";
    name.append(button);
    row.append(name);
    row.insertCell().textContent = `${number.format(segment.count)} · ${percent.format(segment.count / total)}`;
    const median = row.insertCell();
    median.textContent = segment.track.median === null ? "—" : `${number.format(segment.track.median)}\u00a0₽`;
    if (segment.track.count < segment.count) {
      median.title = `По ${number.format(segment.track.count)} из ${number.format(segment.count)} расчётов`;
    }
    return row;
  });
  $("stats-segments-body").replaceChildren(...rows);
  $("stats-segments").hidden = rows.length === 0;
}

function renderStats(stats, filters) {
  const compared = stats.previous !== null;
  const firstDay = stats.previous?.from ?? stats.range.from;
  const incompleteLog = firstDay !== null && firstDay <= "2026-12-01";
  const calculationComparison = { compared, showDelta: !incompleteLog };
  const sample = (metric) => ({ count: metric.count, total: stats.total });
  renderMetric("calc-stats-total", stats.total, stats.previous?.total, calculationComparison);
  renderMetric("stats-leads", stats.leads, stats.previous?.leads, { compared });
  renderMetric("stats-auction-price", stats.auctionPrice.median, stats.previous?.auctionPrice.median, {
    ...calculationComparison, unit: "\u00a0¥", sample: sample(stats.auctionPrice),
  });
  renderMetric("stats-track-price", stats.trackPrice.median, stats.previous?.trackPrice.median, {
    ...calculationComparison, unit: "\u00a0₽", sample: sample(stats.trackPrice),
  });
  $("calc-stats-period").textContent = (stats.range.from ? formatRange(stats.range.from, stats.range.to) : "За всё время") + " · МСК";
  $("stats-comparison-period").textContent = compared ? `Сравнение с ${formatRange(stats.previous.from, stats.previous.to)}` : "";
  const coverage = [];
  if (compared && stats.partialDay) coverage.push("Для последнего дня сравнение идёт до того же времени суток.");
  if (incompleteLog) {
    coverage.push("Данные о расчётах по 1 декабря 2026 года могут быть неполными. Процентные изменения по ним скрыты.");
  }
  $("stats-coverage").hidden = coverage.length === 0;
  $("stats-coverage").textContent = coverage.join(" ");
  $("stats-notes").textContent = "Повторные расчёты учитываются отдельно. Заявки считаются по дате отправки. Бюджет под ключ — оценка Track, сохранённая при расчёте.";

  const hasTrend = stats.total > 0 || (stats.previous?.total ?? 0) > 0;
  $("calc-stats-trend").hidden = !hasTrend;
  $("calc-stats-breakdown").hidden = stats.total === 0;
  $("stats-budget-sample").textContent = stats.trackPrice.count
    ? `Итоговая оценка есть в ${number.format(stats.trackPrice.count)} из ${number.format(stats.total)} расчётов.`
    : "В выбранном периоде нет расчётов с итоговой оценкой.";
  if (hasTrend) renderTrend(stats.trend, compared);
  renderBars("stats-budgets", stats.trackPrice.count ? stats.budgets : [], stats.trackPrice.count);
  for (const group of ["auctions", "ages", "engines"]) {
    renderBars(`calc-stats-${group}`, stats[group], stats.total);
  }
  renderSegments(stats.segments, filters, stats.total);
  $("calc-stats-content").hidden = false;
}

async function loadStats() {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  const query = new URLSearchParams(new FormData(form));
  form.setAttribute("aria-busy", "true");
  setStatus("Загрузка…");
  try {
    const response = await api(`./api/admin_calculation_stats.php?${query}`, { signal: request.signal });
    if (request.signal.aborted) return;
    renderStats(response.stats, query);
    setStatus("");
  } catch (error) {
    if (request.signal.aborted) return;
    if (error.status === 401) {
      $("stats-workspace").hidden = true;
      location.replace(loginUrl);
    } else {
      setStatus(error.message, true);
    }
  } finally {
    if (activeRequest === request) {
      form.removeAttribute("aria-busy");
      activeRequest = null;
    }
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
$("stats-reset").addEventListener("click", () => {
  form.reset();
  toggleDates();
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
  activeRequest?.abort();
  $("stats-workspace").hidden = true;
  $("stats-logout").hidden = true;
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) bootStats();
});
bootStats();
