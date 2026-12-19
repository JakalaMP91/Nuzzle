export const bristolLabels = [
  "Einzelne harte Kügelchen", "Wurstförmig und klumpig", "Wurstförmig mit Rissen",
  "Glatt, weich und geformt", "Weiche Stücke mit klaren Rändern", "Breiig mit ausgefransten Rändern", "Wässrig ohne feste Stücke",
] as const;

export function bristolLabel(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? bristolLabels[value - 1] : undefined;
}
