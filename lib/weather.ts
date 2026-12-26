export type Weather = { temperature: number; humidity?: number; wind?: number };
const conditions: Record<string, string> = { 'clear-night': 'Klar', sunny: 'Sonnig', cloudy: 'Bewölkt', partlycloudy: 'Teils bewölkt', fog: 'Nebel', hail: 'Hagel', lightning: 'Gewitter', 'lightning-rainy': 'Gewitter mit Regen', pouring: 'Starkregen', rainy: 'Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', windy: 'Windig', 'windy-variant': 'Windig', exceptional: 'Unwetter' };

/** Only the values that are shown leave the server; the place stays in Home Assistant. */
export function weatherInfo(attributes: Record<string, unknown>): Weather | null {
  const amount = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max ? value : undefined;
  const raw = amount(attributes.temperature, -100, 150); if (raw === undefined) return null;
  const temperature = attributes.temperature_unit === '°F' ? (raw - 32) / 1.8 : raw, humidity = amount(attributes.humidity, 0, 100), wind = attributes.wind_speed_unit === 'km/h' ? amount(attributes.wind_speed, 0, 500) : undefined;
  return { temperature: Math.round(temperature * 10) / 10, ...(humidity !== undefined ? { humidity } : {}), ...(wind !== undefined ? { wind } : {}) };
}
/** null while the weather is unknown; it is then left out instead of guessed. */
export function weatherText(state: string, weather: Weather | undefined): { label: string; degrees: string; details: string } | null {
  if (!weather || !Object.hasOwn(conditions, state)) return null;
  const degrees = `${Math.round(weather.temperature) || 0} °C`, label = conditions[state];
  return { label, degrees, details: [`Draußen ${label}, ${degrees}`, weather.humidity !== undefined ? `${Math.round(weather.humidity)} % Luftfeuchtigkeit` : '', weather.wind !== undefined ? `Wind ${Math.round(weather.wind)} km/h` : ''].filter(Boolean).join(', ') };
}
