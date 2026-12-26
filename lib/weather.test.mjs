import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherInfo, weatherText } from './weather.ts';

test('weather keeps only what is shown', () => {
  assert.deepEqual(weatherInfo({ temperature: 9.34, temperature_unit: '°C', humidity: 97, wind_speed: 11.5, wind_speed_unit: 'km/h', friendly_name: 'Ort', attribution: 'x' }), { temperature: 9.3, humidity: 97, wind: 11.5 });
  assert.equal(weatherInfo({ temperature: 50, temperature_unit: '°F' }).temperature, 10); assert.equal(weatherInfo({ temperature: '9' }), null); assert.equal(weatherInfo({}), null);
});
test('weather is worded, unknown weather is left out', () => {
  assert.deepEqual(weatherText('cloudy', { temperature: 9.3, humidity: 97, wind: 11.5 }), { label: 'Bewölkt', degrees: '9 °C', details: 'Draußen Bewölkt, 9 °C, 97 % Luftfeuchtigkeit, Wind 12 km/h' });
  assert.equal(weatherText('rainy', { temperature: -.3 }).degrees, '0 °C');
  for (const [state, weather] of [['unavailable', { temperature: 1 }], ['constructor', { temperature: 1 }], ['cloudy', undefined]]) assert.equal(weatherText(state, weather), null);
});
