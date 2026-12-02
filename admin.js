import { DEFAULT_CALCULATION_CONFIG, computeCalculation } from "./calc-core.js?v=5";

let currentConfig = structuredClone(DEFAULT_CALCULATION_CONFIG);
let currentUser = null;
let defaultAuctions = [];
const MAX_FOB_YEN = 999999;
const RATE_VARIABLE_KEYS = ["mntPerRub", "jpyMntRiskMarkup"];
const CALC_STATS_GROUPS = ["auctions", "ages", "engines"];

const excelSample = {
  auctionYen: 2113000,
  fobYen: 90000,
  vehicleAge: "3to5",
  engineType: "gasoline",
  auctionName: "Excel sample",
  engineDisplacementCc: 2000,
  enginePowerHp: 150,
  usdMnt: 3577,
  jpyMnt: 22.51,
  rubPerEur: 84.0742,
};

function $(id) {
  return document.getElementById(id);
}

function setStatus(id, message, kind = "") {
  const el = $(id);
  if (!el) return;
  el.textContent = message || "";
  el.classList.remove("lead-form__status--ok", "lead-form__status--error");
  if (kind === "ok") el.classList.add("lead-form__status--ok");
  if (kind === "error") el.classList.add("lead-form__status--error");
}

async function api(path, options = {}) {
  const resp = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(options.headers || {}),
    },
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || data.ok !== true) {
    throw new Error(data && typeof data.error === "string" ? data.error : "Ошибка API");
  }
  return data;
}

function cloneConfig(config) {
  const cloned = JSON.parse(JSON.stringify(config || DEFAULT_CALCULATION_CONFIG));
  cloned.variables = cloned.variables || {};
  cloned.formulas = {
    ...(DEFAULT_CALCULATION_CONFIG.formulas || {}),
    ...(cloned.formulas || {}),
  };
  cloned.resultRows = {
    ...(DEFAULT_CALCULATION_CONFIG.resultRows || {}),
    ...(cloned.resultRows || {}),
  };
  return cloned;
}

function renderShell() {
  const authed = currentUser !== null;
  $("auth-panel").hidden = authed;
  $("admin-workspace").hidden = !authed;
  $("btn-logout").hidden = !authed;
  if (!authed) clearCalculationStats();
}

function clearCalculationStats() {
  $("calc-stats-content").hidden = true;
  $("calc-stats-total").textContent = "";
  $("calc-stats-period").textContent = "";
  CALC_STATS_GROUPS.forEach((group) => $(`calc-stats-${group}`).replaceChildren());
  setStatus("calc-stats-status", "");
}

function renderCalculationStats(stats) {
  $("calc-stats-total").textContent = formatInt(stats.total);
  const first = stats.firstDate?.split("-").reverse().join(".");
  const last = stats.lastDate?.split("-").reverse().join(".");
  $("calc-stats-period").textContent = stats.total > 0
    ? (first === last ? first : `${first} – ${last}`)
    : "Расчётов пока нет.";
  $("calc-stats-breakdown").hidden = stats.total === 0;

  const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
  for (const group of CALC_STATS_GROUPS) {
    const rows = stats[group].map(({ label, count }) => {
      const share = count / stats.total;
      const row = document.createElement("li");
      row.className = "admin-stats__row";
      const name = document.createElement("span");
      name.textContent = label;
      const value = document.createElement("strong");
      value.className = "admin-stats__count";
      value.textContent = `${formatInt(count)} · ${percent.format(share)}`;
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
  $("calc-stats-content").hidden = false;
}

async function loadCalculationStats() {
  const user = currentUser;
  clearCalculationStats();
  setStatus("calc-stats-status", "Загрузка…");
  try {
    const { stats } = await api("./api/admin_calculation_stats.php");
    if (user !== currentUser) return;
    renderCalculationStats(stats);
    setStatus("calc-stats-status", "");
  } catch (err) {
    if (user !== currentUser) return;
    setStatus("calc-stats-status", err instanceof Error ? err.message : "Не удалось загрузить статистику.", "error");
  }
}

function renderConfig() {
  $("config-name").value = currentConfig.name || "";
  const meta = currentConfig._meta || {};
  const version = currentConfig.versionId ? `#${currentConfig.versionId}` : "дефолт";
  $("config-meta").textContent = `Версия: ${version}. Статус: ${meta.status || "default"}.`;
  renderAuctionFob();

  const vars = currentConfig.variables || {};
  renderVariableRows("rates-table", Object.entries(vars).filter(([key]) => RATE_VARIABLE_KEYS.includes(key)), {
    removable: false,
    lockedKey: true,
  });
  renderVariableRows("variables-table", Object.entries(vars).filter(([key]) => !RATE_VARIABLE_KEYS.includes(key)), {
    removable: true,
  });

  const formulasList = $("formulas-list");
  formulasList.innerHTML = "";
  Object.entries(currentConfig.formulas || {}).forEach(([key, formula]) => {
    const editorText = formulaToEditorText(formula);
    if (editorText.trim().startsWith("{")) return;
    const row = document.createElement("div");
    row.className = "admin-formula-row";
    const resultKey = resultKeyForFormula(key);
    const resultRow = resultKey ? currentConfig.resultRows?.[resultKey] || {} : null;
    const label = resultRow ? String(resultRow.label || defaultResultLabel(resultKey)) : "";
    const description = resultRow ? String(resultRow.description || "") : "";
    const cardTitle = label || friendlyFormulaName(key);
    row.innerHTML = `
      <div class="admin-formula-head">
        <div>
          <h3>${escapeHtml(cardTitle)}</h3>
          <p class="admin-muted">${escapeHtml(formulaHint(key))}</p>
        </div>
        <span class="admin-lock-badge">Базовая формула</span>
      </div>
      <label class="field admin-formula-main">
        <span class="field__label">Как считается</span>
        <textarea data-formula-body="${escapeAttr(key)}" spellcheck="false" placeholder="Например: japanMntTotal + trainDeliveryMnt">${escapeHtml(editorText)}</textarea>
      </label>
      ${resultKey ? `
        <label class="field">
          <span class="field__label">Название для пользователя</span>
          <input type="text" data-result-label="${escapeAttr(resultKey)}" value="${escapeAttr(label)}" />
        </label>
        <label class="field">
          <span class="field__label">Описание</span>
          <textarea data-result-description="${escapeAttr(resultKey)}">${escapeHtml(description)}</textarea>
        </label>
      ` : `<div class="admin-muted">Служебная формула, не выводится отдельной строкой результата.</div>`}
      <details class="admin-tech-details">
        <summary>Технические настройки</summary>
        <label class="field">
          <span class="field__label">Код формулы</span>
          <input type="text" data-formula-key="${escapeAttr(key)}" value="${escapeAttr(key)}" aria-label="Код формулы" />
        </label>
        <p class="admin-muted">Доступные значения: ${escapeHtml(availableRefsText())}</p>
      </details>
    `;
    formulasList.appendChild(row);
  });

  const shownResultKeys = new Set(
    Object.keys(currentConfig.formulas || {})
      .map((key) => resultKeyForFormula(key))
      .filter(Boolean)
  );
  Object.entries(currentConfig.resultRows || {}).forEach(([resultKey, item]) => {
    if (shownResultKeys.has(resultKey)) return;
    const row = document.createElement("div");
    row.className = "admin-formula-row admin-formula-row--system";
    const label = item && typeof item === "object" ? String(item.label || defaultResultLabel(resultKey)) : defaultResultLabel(resultKey);
    const description = item && typeof item === "object" ? String(item.description || "") : "";
    row.innerHTML = `
      <div class="admin-formula-head">
        <div>
          <h3>${escapeHtml(label)}</h3>
          <p class="admin-muted">Системная строка результата. Сумма считается кодом калькулятора.</p>
        </div>
        <span class="admin-lock-badge">Без формулы</span>
      </div>
      <label class="field">
        <span class="field__label">Название для пользователя</span>
        <input type="text" data-result-label="${escapeAttr(resultKey)}" value="${escapeAttr(label)}" />
      </label>
      <label class="field">
        <span class="field__label">Описание</span>
        <textarea data-result-description="${escapeAttr(resultKey)}">${escapeHtml(description)}</textarea>
      </label>
      <details class="admin-tech-details">
        <summary>Технические настройки</summary>
        <p class="admin-muted">Код строки результата: <code>${escapeHtml(resultKey)}</code></p>
      </details>
    `;
    formulasList.appendChild(row);
  });
}

function renderAuctionFob() {
  const rows = defaultAuctions.map((auction) => {
    const row = document.createElement("label");
    row.className = "field admin-fob-row";
    const label = document.createElement("span");
    label.textContent = `${auction.name} · ${auction.port}`;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = String(MAX_FOB_YEN);
    input.step = "1";
    input.value = String(currentConfig.auctionFob?.[auction.name] ?? auction.fobYen);
    row.append(label, input);
    return row;
  });
  $("auction-fob-table").replaceChildren(...rows);
  filterAuctionFob();
}

function filterAuctionFob() {
  const query = $("auction-fob-search").value.trim().toLowerCase();
  let matches = 0;
  for (const row of $("auction-fob-table").children) {
    row.hidden = !row.textContent.toLowerCase().includes(query);
    if (!row.hidden) matches++;
  }
  $("auction-fob-empty").hidden = matches > 0;
}

function collectAuctionFob() {
  const inputs = $("auction-fob-table").querySelectorAll("input");
  return Object.fromEntries(defaultAuctions.flatMap((auction, index) => {
    const yen = inputs[index].valueAsNumber;
    if (!Number.isInteger(yen) || yen < 1 || yen > MAX_FOB_YEN) {
      throw new Error(`FOB для ${auction.name} должен быть целым числом от 1 до 999 999 ¥.`);
    }
    return yen === auction.fobYen ? [] : [[auction.name, yen]];
  }));
}

function renderVariableRows(containerId, entries, options = {}) {
  const table = $(containerId);
  if (!table) return;
  table.innerHTML = "";
  entries.forEach(([key, item]) => {
    const row = document.createElement("div");
    row.className = "admin-var-row";
    const label = item && typeof item === "object" && "label" in item ? String(item.label || "") : key;
    const value = item && typeof item === "object" && "value" in item ? item.value : item;
    row.innerHTML = `
      <input type="text" data-var-key="${escapeAttr(key)}" value="${escapeAttr(key)}" aria-label="Ключ переменной" ${options.lockedKey ? "readonly" : ""} />
      <div>
        <input type="text" data-var-label="${key}" value="${escapeAttr(label)}" aria-label="Название ${escapeAttr(key)}" />
        <div class="admin-var-key">${escapeHtml(hintForVariable(key))}</div>
      </div>
      <input type="number" step="any" data-var-value="${key}" value="${escapeAttr(String(value ?? ""))}" aria-label="Значение ${escapeAttr(key)}" />
      ${options.removable ? `<button type="button" class="btn btn--ghost btn--sm admin-remove-btn" data-remove-var="${escapeAttr(key)}">×</button>` : `<span></span>`}
    `;
    table.appendChild(row);
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

function hintForVariable(key) {
  const hints = {
    mntPerRub: "Ручной утренний курс обменника: сколько тугриков за 1 рубль.",
    jpyMntRiskMarkup: "Надбавка к курсу JPY Khan Bank, сейчас 0.6.",
    agentFixedMnt: "Фиксированная комиссия посредника, добавляется перед переводом в рубли.",
    japanFixedMnt: "Дополнительные 15000 MNT из Excel.",
  };
  return hints[key] || "Можно менять и сохранять как черновик.";
}

function formulaHint(key) {
  const hints = {
    auctionCommissionYen: "Ступенчатая таблица Extra fee.",
    japanYenTotal: "Сумма японской части в йенах.",
    japanMntTotal: "Японская часть в тугриках.",
    invoiceRubTrain: "Рублёвый инвойс Train.",
    invoiceRubTrack: "Рублёвый инвойс Track.",
  };
  return hints[key] || "Результат можно использовать в других формулах.";
}

function friendlyFormulaName(key) {
  const names = {
    auctionCommissionYen: "Extra fee аукциона",
    japanYenTotal: "Японская часть в йенах",
    japanMntTotal: "Расходы по Японии",
    trainDeliveryUsd: "Доставка Train в долларах",
    trackDeliveryUsd: "Доставка Track в долларах",
    rubInvoiceMntEquivalent: "Таможенная очистка в тугриках",
    trainDeliveryMnt: "Расходы до Монголии Train",
    trackDeliveryMnt: "Расходы до Монголии Track",
    invoiceMntTrain: "Инвойс Train до комиссии",
    invoiceMntTrack: "Инвойс Track до комиссии",
    payableMntTrain: "Инвойс Train с комиссией",
    payableMntTrack: "Инвойс Track с комиссией",
    invoiceRubTrain: "Оплата Train в рублях",
    invoiceRubTrack: "Оплата Track в рублях",
    invoiceYenTrain: "Инвойс Train в йенах для таможни",
    invoiceYenTrack: "Инвойс Track в йенах для таможни",
  };
  return names[key] || key;
}

function availableRefsText() {
  const variableKeys = Object.keys(currentConfig.variables || {});
  const formulaKeys = Object.keys(currentConfig.formulas || {});
  return [...variableKeys, ...formulaKeys].join(", ");
}

function resultKeyForFormula(formulaKey) {
  const map = {
    japanMntTotal: "japanMntTotal",
    trainDeliveryMnt: "deliveryMnt",
    rubInvoiceMntEquivalent: "rubInvoiceMntEquivalent",
    invoiceMntTrain: "invoiceMnt",
    invoiceRubTrain: "invoiceRub",
  };
  return map[formulaKey] || "";
}

function defaultResultLabel(resultKey) {
  const item = DEFAULT_CALCULATION_CONFIG.resultRows?.[resultKey];
  return item && typeof item === "object" ? String(item.label || resultKey) : resultKey;
}

function formulaToEditorText(formula) {
  if (formula && typeof formula === "object" && formula.op === "expr") {
    return String(formula.expr || "");
  }
  const expression = blockToExpression(formula);
  return expression || JSON.stringify(formula || {}, null, 2);
}

function blockToExpression(node) {
  if (typeof node === "number") return String(node);
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  if (Object.prototype.hasOwnProperty.call(node, "ref")) return String(node.ref);
  if (Object.prototype.hasOwnProperty.call(node, "value")) return String(node.value);
  const args = Array.isArray(node.args) ? node.args : [];
  if (node.op === "sum") return args.map((item) => blockToExpression(item)).filter(Boolean).join(" + ");
  if (node.op === "mul") return args.map((item) => wrapExpression(blockToExpression(item))).filter(Boolean).join(" * ");
  if (node.op === "div") return `${wrapExpression(blockToExpression(args[0]))} / ${wrapExpression(blockToExpression(args[1]))}`;
  if (node.op === "percent") return `${wrapExpression(blockToExpression(node.base ?? args[0]))} * ${wrapExpression(blockToExpression(node.rate ?? args[1]))} / 100`;
  return "";
}

function wrapExpression(expr) {
  const s = String(expr || "").trim();
  if (s === "") return "0";
  return /[+\-]/.test(s) ? `(${s})` : s;
}

function formulaFromEditorText(text) {
  const source = String(text || "").trim();
  if (source === "") throw new Error("Простая формула не может быть пустой");
  return { op: "expr", expr: source };
}

function assertIdentifier(value, label) {
  const key = String(value || "").trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
    throw new Error(`${label}: используйте латиницу, цифры и _, первый символ должен быть буквой.`);
  }
  return key;
}

function collectConfigFromForm() {
  const next = cloneConfig(currentConfig);
  next.auctionFob = collectAuctionFob();
  next.name = String($("config-name").value || "").trim() || "Схема расчёта";
  next.variables = {};
  document.querySelectorAll(".admin-var-row").forEach((row) => {
    const keyEl = row.querySelector("[data-var-key]");
    const labelEl = row.querySelector("[data-var-label]");
    const valueEl = row.querySelector("[data-var-value]");
    if (!(keyEl instanceof HTMLInputElement) || !(valueEl instanceof HTMLInputElement)) return;
    const key = assertIdentifier(keyEl.value, "Ключ переменной");
    const label = labelEl instanceof HTMLInputElement && labelEl.value.trim() !== "" ? labelEl.value.trim() : key;
    const value = Number(valueEl.value);
    next.variables[key] = {
      label,
      value: Number.isFinite(value) ? value : 0,
    };
  });

  const preservedFormulas = {};
  Object.entries(currentConfig.formulas || {}).forEach(([key, formula]) => {
    if (!blockToExpression(formula) && !(formula && typeof formula === "object" && formula.op === "expr")) {
      preservedFormulas[key] = formula;
    }
  });
  next.formulas = { ...preservedFormulas };
  document.querySelectorAll(".admin-formula-row").forEach((row) => {
    const keyEl = row.querySelector("[data-formula-key]");
    const bodyEl = row.querySelector("[data-formula-body]");
    if (!(keyEl instanceof HTMLInputElement) || !(bodyEl instanceof HTMLTextAreaElement)) return;
    const key = assertIdentifier(keyEl.value, "Название формулы");
    next.formulas[key] = formulaFromEditorText(bodyEl.value);
  });

  next.resultRows = {};
  document.querySelectorAll("[data-result-label], [data-result-description]").forEach((el) => {
    const key =
      el.getAttribute("data-result-label") ||
      el.getAttribute("data-result-description") ||
      "";
    if (key && !next.resultRows[key]) {
      next.resultRows[key] = { label: defaultResultLabel(key), description: "" };
    }
  });
  document.querySelectorAll(".admin-formula-row").forEach((row) => {
    const labelEl = row.querySelector("[data-result-label]");
    const descEl = row.querySelector("[data-result-description]");
    const key =
      labelEl instanceof HTMLInputElement
        ? labelEl.getAttribute("data-result-label")
        : descEl instanceof HTMLTextAreaElement
          ? descEl.getAttribute("data-result-description")
          : "";
    if (!key) return;
    next.resultRows[key] = {
      label: labelEl instanceof HTMLInputElement ? labelEl.value.trim() || key : key,
      description: descEl instanceof HTMLTextAreaElement ? descEl.value.trim() : "",
    };
  });
  return next;
}

function previewConfig() {
  const config = collectConfigFromForm();
  const mntPerRub = Number(config.variables?.mntPerRub?.value);
  const sample = {
    ...excelSample,
    mntPerRub,
    rubPerYen: (Number(excelSample.jpyMnt) + Number(config.variables?.jpyMntRiskMarkup?.value || 0)) / mntPerRub,
  };
  const snap = computeCalculation(sample, config);
  const out = snap.outputs;
  $("preview-output").textContent = [
    `Схема: ${config.name}`,
    `JPY_MNT с риском: ${formatNum(out.jpyMnt)} ₮/¥`,
    `USD_MNT: ${formatNum(out.usdMnt)} ₮/$`,
    `MNT_RUB: ${formatNum(out.mntPerRub)} ₮/₽`,
    "",
    `Japan MNT: ${formatInt(out.japanMntTotal)} ₮`,
    `Train delivery MNT: ${formatInt(out.trainDeliveryMnt)} ₮`,
    `Track delivery MNT: ${formatInt(out.trackDeliveryMnt)} ₮`,
    `Invoice Train: ${formatInt(out.bankTrain.totalRub)} ₽`,
    `Invoice Track: ${formatInt(out.bankTrack.totalRub)} ₽`,
    `Grand Train: ${formatInt(out.grandTotalTrainRub)} ₽`,
    `Grand Track: ${formatInt(out.grandTotalTrackRub)} ₽`,
  ].join("\n");
  return config;
}

function formatInt(value) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatNum(value) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(Number(value) || 0);
}

/* ---------- Ручной курс тугрика на сегодня ---------- */

/** Насколько ручной курс может отличаться от последнего курса банка без переспроса. */
const MANUAL_RATE_DRIFT_WARN = 0.03;

let manualRatesState = null;

/** «28.10 09:12» в часовом поясе компьютера менеджера. */
function formatLocalMoment(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Принимает «3 599», «23,01» и «23.01». */
function parseRateInput(value) {
  const n = Number(String(value || "").replace(/[\s ]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

function renderManualRates(state) {
  manualRatesState = state;
  const { active, bank } = state;

  const stateEl = $("manual-rates-state");
  stateEl.classList.toggle("admin-manual-rates__state--active", Boolean(active));
  if (active) {
    const who = active.setBy ? `, ${active.setBy}` : "";
    stateEl.textContent =
      `Сегодня действует ручной курс: $ ${formatNum(active.usdMnt)} ₮ · ¥ ${formatNum(active.jpyMnt)} ₮ ` +
      `(введён ${formatLocalMoment(active.setAt)}${who}).`;
  } else {
    stateEl.textContent = "Ручной курс на сегодня не задан — калькулятор берёт курс Khan Bank.";
  }

  const bankSource = bank?.source === "DTA.mn" ? "Khan Bank / ДТА (dta.mn)" : "Khan Bank";
  $("manual-rates-bank").textContent = bank
    ? `${bankSource}: $ ${formatNum(bank.usdMnt)} ₮ · ¥ ${formatNum(bank.jpyMnt)} ₮ ` +
      `(${bank.date || "дата курса неизвестна"}${bank.stale ? ", устарел" : ""}).`
    : "Автоматический курс Khan Bank пока не получен.";

  $("btn-manual-clear").hidden = !active;

  // Поля заполняем только действующим ручным курсом: курс банка мог устареть,
  // и подставленное число легко применить, не сверив с сайтом. Он виден в подсказке.
  const usdInput = $("manual-usd-mnt");
  const jpyInput = $("manual-jpy-mnt");
  usdInput.value = active ? String(active.usdMnt) : "";
  jpyInput.value = active ? String(active.jpyMnt) : "";
  usdInput.placeholder = bank ? `Например, ${formatNum(bank.usdMnt)}` : "Например, 3599";
  jpyInput.placeholder = bank ? `Например, ${formatNum(bank.jpyMnt)}` : "Например, 23,01";
}

async function loadManualRates() {
  try {
    renderManualRates(await api("./api/admin_manual_rates.php", { method: "GET", headers: {} }));
  } catch (err) {
    $("manual-rates-state").textContent = "Не удалось загрузить ручной курс.";
    setStatus("manual-rates-status", err instanceof Error ? err.message : "Ошибка загрузки", "error");
  }
}

function wireManualRates() {
  $("manual-rates-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const usdMnt = parseRateInput($("manual-usd-mnt").value);
    const jpyMnt = parseRateInput($("manual-jpy-mnt").value);
    if (!Number.isFinite(usdMnt) || !Number.isFinite(jpyMnt)) {
      setStatus("manual-rates-status", "Впишите оба курса числами.", "error");
      return;
    }

    const bank = manualRatesState && manualRatesState.bank;
    if (bank) {
      const drift = Math.max(Math.abs(usdMnt / bank.usdMnt - 1), Math.abs(jpyMnt / bank.jpyMnt - 1));
      const confirmed =
        drift <= MANUAL_RATE_DRIFT_WARN ||
        window.confirm(
          `Курс отличается от последнего курса Khan Bank на ${(drift * 100).toFixed(1)}%. Проверьте цифры. Сохранить?`
        );
      if (!confirmed) return;
    }

    try {
      const state = await api("./api/admin_manual_rates.php", {
        method: "POST",
        body: JSON.stringify({ action: "set", usdMnt, jpyMnt }),
      });
      renderManualRates(state);
      setStatus("manual-rates-status", "Курс применён — калькулятор считает по нему до конца дня.", "ok");
    } catch (err) {
      setStatus("manual-rates-status", err instanceof Error ? err.message : "Ошибка сохранения", "error");
    }
  });

  $("btn-manual-clear").addEventListener("click", async () => {
    try {
      const state = await api("./api/admin_manual_rates.php", {
        method: "POST",
        body: JSON.stringify({ action: "clear" }),
      });
      renderManualRates(state);
      setStatus("manual-rates-status", "Ручной курс сброшен — калькулятор снова берёт курс Khan Bank.", "ok");
    } catch (err) {
      setStatus("manual-rates-status", err instanceof Error ? err.message : "Ошибка сброса", "error");
    }
  });
}

/** Загружает данные разделов после входа. */
async function loadWorkspace() {
  await Promise.all([loadManualRates(), loadConfig(), loadCalculationStats()]);
}

async function loadSession() {
  try {
    const session = await api("./api/admin_session.php", { method: "GET", headers: {} });
    currentUser = session.authenticated ? session.user : null;
    renderShell();
    if (currentUser) {
      await loadWorkspace();
    }
  } catch (err) {
    currentUser = null;
    renderShell();
    setStatus("auth-status", err instanceof Error ? err.message : "Ошибка проверки сессии", "error");
  }
}

async function loadConfig() {
  const data = await api("./api/admin_config.php", { method: "GET", headers: {} });
  if (!Array.isArray(data.defaultAuctions) || !data.defaultAuctions.length) {
    throw new Error("Не удалось загрузить ставки FOB.");
  }
  defaultAuctions = data.defaultAuctions;
  currentConfig = cloneConfig(data.config || DEFAULT_CALCULATION_CONFIG);
  renderConfig();
  previewConfig();
}

function wireAuthForms() {
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    try {
      const data = await api("./api/admin_login.php", {
        method: "POST",
        body: JSON.stringify({
          username: fd.get("username"),
          password: fd.get("password"),
        }),
      });
      currentUser = data.user;
      setStatus("auth-status", "");
      renderShell();
      await loadWorkspace();
    } catch (err) {
      setStatus("auth-status", err instanceof Error ? err.message : "Ошибка входа", "error");
    }
  });

  $("setup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    try {
      const data = await api("./api/admin_setup.php", {
        method: "POST",
        body: JSON.stringify({
          setupToken: fd.get("setupToken"),
          username: fd.get("username"),
          password: fd.get("password"),
        }),
      });
      currentUser = data.user;
      setStatus("auth-status", "");
      renderShell();
      await loadWorkspace();
    } catch (err) {
      setStatus("auth-status", err instanceof Error ? err.message : "Ошибка setup", "error");
    }
  });
}

function wireAdminActions() {
  $("auction-fob-search").addEventListener("input", filterAuctionFob);

  $("btn-add-variable").addEventListener("click", () => {
    try {
      currentConfig = collectConfigFromForm();
      let i = 1;
      while (currentConfig.variables[`customVar${i}`]) i += 1;
      currentConfig.variables[`customVar${i}`] = {
        label: `Новая переменная ${i}`,
        value: 0,
      };
      renderConfig();
      setStatus("admin-status", "Переменная добавлена. Переименуйте ключ латиницей и задайте значение.", "ok");
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Не удалось добавить переменную", "error");
    }
  });

  $("variables-table").addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const key = target.getAttribute("data-remove-var");
    if (!key) return;
    try {
      target.closest(".admin-var-row")?.remove();
      currentConfig = collectConfigFromForm();
      renderConfig();
      setStatus("admin-status", `Переменная ${key} удалена из черновика.`, "ok");
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Не удалось удалить переменную", "error");
    }
  });

  $("btn-add-formula").addEventListener("click", () => {
    try {
      currentConfig = collectConfigFromForm();
      let i = 1;
      while (currentConfig.formulas[`customFormula${i}`]) i += 1;
      currentConfig.formulas[`customFormula${i}`] = { op: "expr", expr: "0" };
      renderConfig();
      setStatus("admin-status", "Формула добавлена. Задайте имя результата и выражение.", "ok");
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Не удалось добавить формулу", "error");
    }
  });

  $("btn-preview").addEventListener("click", () => {
    try {
      previewConfig();
      setStatus("admin-status", "Проверка выполнена.", "ok");
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Ошибка проверки", "error");
    }
  });

  $("btn-save").addEventListener("click", async () => {
    try {
      const config = previewConfig();
      const data = await api("./api/admin_config.php", {
        method: "POST",
        body: JSON.stringify({ config }),
      });
      currentConfig = cloneConfig(data.config);
      renderConfig();
      setStatus("admin-status", `Черновик сохранён: #${data.id}.`, "ok");
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Ошибка сохранения", "error");
    }
  });

  $("btn-publish").addEventListener("click", async () => {
    try {
      if (!currentConfig.versionId) {
        throw new Error("Сначала сохраните черновик.");
      }
      const editedFob = Object.entries(collectAuctionFob());
      const savedFob = currentConfig.auctionFob || {};
      if (editedFob.length !== Object.keys(savedFob).length || editedFob.some(([name, yen]) => savedFob[name] !== yen)) {
        throw new Error("Сохраните изменения FOB в черновике перед публикацией.");
      }
      const data = await api("./api/admin_publish_config.php", {
        method: "POST",
        body: JSON.stringify({ versionId: currentConfig.versionId }),
      });
      setStatus("admin-status", `Опубликована версия #${data.activeVersionId}.`, "ok");
      await loadConfig();
    } catch (err) {
      setStatus("admin-status", err instanceof Error ? err.message : "Ошибка публикации", "error");
    }
  });

  $("btn-logout").addEventListener("click", async () => {
    await api("./api/admin_logout.php", { method: "POST", body: "{}" }).catch(() => null);
    currentUser = null;
    renderShell();
  });
}

(function bootAdmin() {
  wireAuthForms();
  wireAdminActions();
  wireManualRates();
  renderShell();
  loadSession();
})();
