// Work exclusively from the units and meters already authorized by the API.
export function buildUtilityOverview(units, meters, readings) {
  const withReading = new Set(readings.map((reading) => reading.meter_id));
  const counts = new Map(
    units.map((unit) => [
      unit.id,
      {
        ...unit,
        meters: 0,
        withReading: 0,
        water: 0,
        electricity: 0,
      },
    ]),
  );
  for (const meter of meters) {
    const unit = counts.get(meter.unit_id);
    if (!unit || !meter.active || !["water", "electricity"].includes(meter.kind)) continue;
    unit.meters++;
    unit[meter.kind]++;
    if (withReading.has(meter.id)) unit.withReading++;
  }
  return [...counts.values()];
}
