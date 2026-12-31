import test from "node:test";
import assert from "node:assert/strict";
import { buildUtilityOverview } from "../lib/utility-meter-overview.mjs";

test("conta água e energia por unidade autorizada, sem duplicar leituras ou contar inativos", () => {
  const units = [
    { id: "a", name: "Unidade A" },
    { id: "b", name: "Unidade B" },
  ];
  const meters = [
    { id: "w1", unit_id: "a", kind: "water", active: true },
    { id: "w2", unit_id: "a", kind: "water", active: true },
    { id: "e1", unit_id: "a", kind: "electricity", active: true },
    { id: "e2", unit_id: "a", kind: "electricity", active: false },
    { id: "x", unit_id: "unidade-nao-autorizada", kind: "water", active: true },
  ];
  assert.deepEqual(
    buildUtilityOverview(units, meters, [
      { meter_id: "w1" },
      { meter_id: "w1" },
      { meter_id: "e2" },
    ]),
    [
      { ...units[0], meters: 3, withReading: 1, water: 2, electricity: 1 },
      { ...units[1], meters: 0, withReading: 0, water: 0, electricity: 0 },
    ],
  );
});
