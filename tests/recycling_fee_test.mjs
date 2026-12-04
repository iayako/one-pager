import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  computeCalculation, customsClearanceFeeRub, DEFAULT_CALCULATION_CONFIG, importDutyUnder3Rub, recyclingFeeRub,
} from "../calc-core.js";

const gasoline = {
  engineType: "gasoline",
  engineDisplacementCc: 1998,
  enginePowerHp: 180,
  vehicleAge: "under3",
};

const fee = (changes = {}) => recyclingFeeRub({ ...gasoline, ...changes });

test("the three Russian customs payments have separate result rows with recycling directly after duty", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const rows = [...html.matchAll(/<dt>([^<]+)<\/dt>\s*<dd id="([^"]+)"/g)];
  const first = rows.findIndex(([, , id]) => id === "out-clearance-track");
  assert.notEqual(first, -1);
  const configRows = DEFAULT_CALCULATION_CONFIG.resultRows;
  assert.deepEqual(rows.slice(first, first + 3).map(([, label, id]) => [label, id]), [
    [configRows.clearanceFeeRub.label, "out-clearance-track"],
    [configRows.importDutyRub.label, "out-duty-track"],
    [configRows.recyclingFeeRub.label, "out-recycling-track"],
  ]);
  assert.doesNotMatch(html, /id="out-customs-track"/);
});

test("reference customs calculation for a declared value of 2,344,335 RUB", () => {
  const value = 2_344_335;
  assert.equal(customsClearanceFeeRub(value), 13_541);
  assert.equal(importDutyUnder3Rub(value, 89.9289, 1986), 1_125_281);
  assert.equal(fee({ enginePowerHp: 171, engineDisplacementCc: 1986 }), 990_000);
});

const hokkaido = {
  ...gasoline, engineDisplacementCc: 1986, enginePowerHp: 171,
  auctionYen: 3_600_000, fobYen: 98_000, usdMnt: 3613, jpyMnt: 22.64,
  rubPerEur: 89.9289, mntPerRub: 42.8, trackCarrierUsd: 650,
};

test("HONDA HOKKAIDO: use the payable invoice with agent commission for each route", () => {
  const { outputs: o } = computeCalculation(hokkaido);
  assert.equal(o.bankTrack.totalRub, 2_344_335);
  assert.deepEqual(o.customsTrack, {
    customsValueRub: 2_344_335, clearanceFeeRub: 13_541, importDutyRub: 1_125_281,
    recyclingFeeRub: 990_000, totalRub: 2_128_822,
  });
  assert.equal(o.grandTotalTrackRub, 4_513_157);
  assert.equal(o.customsTrain.customsValueRub, o.bankTrain.totalRub);
  assert.notEqual(o.bankTrain.totalRub, o.bankTrack.totalRub);
  assert.equal(o.customsTrain.importDutyRub, Math.round(o.bankTrain.totalRub * 0.48));
});

test("commission can change the clearance bracket and the minimum duty per cc", () => {
  const config = structuredClone(DEFAULT_CALCULATION_CONFIG);
  config.variables.mntPerRub.value = 50;
  config.variables.agentFixedMnt.value = 500_000;
  config.formulas.invoiceMntTrack = { value: 1_199_000 * 50 };
  // The invoice crosses both 1,200,000 RUB and 16,700 EUR at this rate.
  const car = { ...hokkaido, mntPerRub: 50, rubPerEur: 72 };
  const withFee = computeCalculation(car, config).outputs.customsTrack;
  config.variables.agentFixedMnt.value = 0;
  const withoutFee = computeCalculation(car, config).outputs.customsTrack;
  assert.equal(withoutFee.customsValueRub, 1_199_000);
  assert.equal(withoutFee.clearanceFeeRub, 4924);
  assert.equal(withoutFee.importDutyRub, 575_520);
  assert.equal(withFee.customsValueRub, 1_209_000);
  assert.equal(withFee.clearanceFeeRub, 13_541);
  assert.equal(withFee.importDutyRub, 786_456); // 5.5 × 1986 × 72
  for (const [vehicleAge, rate] of [["3to5", 2.7], ["over5", 4.8]]) {
    for (const commission of [0, 500_000]) {
      config.variables.agentFixedMnt.value = commission;
      const { customsTrack } = computeCalculation({ ...car, vehicleAge }, config).outputs;
      assert.equal(customsTrack.importDutyRub, Math.round(1986 * rate * 72));
      assert.equal(customsTrack.recyclingFeeRub, 1_642_000);
    }
  }
});

test("2027 control case: gasoline, 1998 cc, 180 hp", () => {
  assert.equal(fee(), 990_000);
  assert.equal(fee({ vehicleAge: "3to5" }), 1_642_000);
  assert.equal(fee({ vehicleAge: "over5" }), 1_642_000);
});

test("do not quote a result with an invalid payable invoice", () => {
  for (const invoice of [0, -1]) {
    const config = structuredClone(DEFAULT_CALCULATION_CONFIG);
    config.formulas.invoiceRubTrack = { value: invoice };
    assert.throws(() => computeCalculation(hokkaido, config), RangeError);
  }
});

test("age options put exactly three years in the younger bracket", () => {
  const form = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(form, /value="under3">До 3 лет включительно/);
  assert.match(form, /value="3to5">Старше 3 лет, до 5 лет включительно/);
  assert.equal(fee({ enginePowerHp: 160 }), 3_400);
  assert.equal(fee({ enginePowerHp: 160, vehicleAge: "3to5" }), 5_200);
});

test("the 2027 notice is beside the total and the assets are versioned", () => {
  const form = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(form, /id="out-grand-track"[\s\S]*?<p class="recycling-notice">В итог включён утильсбор по ставкам 2027 года\. Если оплатить утильсбор до 1 января 2027 года, сумма может отличаться<\/p>/);
  assert.match(form, /app\.js\?v=\d+/);
  assert.match(form, /styles\.css\?v=\d+/);
});

test("power edges 160/161 hp and the statutory intervals in kW", () => {
  assert.equal(fee({ enginePowerHp: 160 }), 3_400);
  assert.equal(fee({ enginePowerHp: 161 }), 990_000);
  assert.equal(fee({ enginePowerKw: 117.68 }), 3_400);
  assert.equal(fee({ enginePowerKw: 117.69 }), 990_000);
  assert.equal(fee({ enginePowerKw: 139.75 }), 990_000);
  assert.equal(fee({ enginePowerKw: 139.76 }), 1_048_000);
  assert.equal(fee({ enginePowerKw: 367.75 }), 3_088_800);
  assert.equal(fee({ enginePowerKw: 367.76 }), 3_521_800);
});

test("engine volume edges include the upper bound", () => {
  const volumes = [
    [1000, 338_000], [1001, 990_000], [2000, 990_000],
    [2001, 2_537_400], [3000, 2_537_400], [3001, 2_898_800],
    [3500, 2_898_800], [3501, 3_680_200],
  ];
  for (const [engineDisplacementCc, expected] of volumes) {
    assert.equal(fee({ engineDisplacementCc }), expected, `${engineDisplacementCc} cc`);
  }
  assert.equal(fee({ engineDisplacementCc: 3000, enginePowerHp: 160 }), 3_400);
  assert.equal(fee({ engineDisplacementCc: 3001, enginePowerHp: 160 }), 2_842_400);
});

test("series hybrids use documented 30-minute traction power and the electric table", () => {
  const series = { engineType: "hybrid", hybridType: "series", engineDisplacementCc: 3501 };
  assert.equal(fee({ ...series, electricPowerKw: 58.84 }), 3_400);
  assert.equal(fee({ ...series, electricPowerKw: 58.85 }), 1_090_400);
  assert.equal(fee({ ...series, electricPowerKw: 58.85, vehicleAge: "3to5" }), 1_805_800);
});

test("other hybrids add combustion and documented 30-minute electrical power", () => {
  const hybrid = { engineType: "hybrid", hybridType: "other", enginePowerKw: 100 };
  assert.equal(fee({ ...hybrid, electricPowerKw: 17.68 }), 3_400);
  assert.equal(fee({ ...hybrid, electricPowerKw: 17.69 }), 990_000);
  assert.equal(fee({ ...hybrid, electricPowerKw: 17.69, vehicleAge: "over5" }), 1_642_000);
  assert.equal(fee({ ...hybrid, electricPowerKw: 17.69, engineDisplacementCc: 2001 }), 2_537_400);
  assert.throws(() => fee({ ...hybrid, electricPowerKw: null }), RangeError);
  assert.throws(() => fee({ ...hybrid, hybridType: "" }), RangeError);
  assert.throws(() => fee({ enginePowerHp: 0 }), RangeError);
  assert.throws(() => fee({ engineDisplacementCc: 0 }), RangeError);
});

test("include the fee once in customs and both final price variants", () => {
  const data = {
    ...gasoline,
    auctionYen: 2_113_000, fobYen: 90_000, jpyMnt: 22.51, usdMnt: 3577, rubPerEur: 84.0742,
  };
  for (const [vehicleAge, expected] of [["under3", 990_000], ["3to5", 1_642_000], ["over5", 1_642_000]]) {
    const { outputs } = computeCalculation({ ...data, vehicleAge });
    for (const variant of ["Train", "Track"]) {
      const customs = outputs[`customs${variant}`];
      assert.equal(customs.recyclingFeeRub, expected);
      assert.equal(customs.totalRub, customs.clearanceFeeRub + customs.importDutyRub + expected);
      assert.equal(
        outputs[`grandTotal${variant}Rub`],
        outputs[`bank${variant}`].totalRub + customs.clearanceFeeRub + customs.importDutyRub + expected + outputs.labRub
      );
    }
  }
});
