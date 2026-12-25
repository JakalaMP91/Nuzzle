import type { SceneDevice } from './dashboard-scene.ts';
import type { MediaInfo } from './home-assistant-media.ts';

type Reading = { entity_id: string; state: string; media?: MediaInfo };
export type DeviceStatus = { known: boolean; active: boolean; attention: boolean; label: string; details: string[]; progress: number | null; badge: string | null };

// States of the WashData integration.
const laundryStates: Record<string, string> = { off: 'Aus', idle: 'Bereit', starting: 'Startet', running: 'Läuft', paused: 'Pausiert', user_paused: 'Pausiert', ending: 'Gleich fertig', finished: 'Fertig', anti_wrinkle: 'Knitterschutz', delay_wait: 'Wartet auf Start', interrupted: 'Unterbrochen', force_stopped: 'Abgebrochen', clean: 'Fertig, noch voll' };
const laundryActive = new Set(['starting', 'running', 'paused', 'user_paused', 'ending', 'anti_wrinkle', 'delay_wait']);
const laundryAttention = new Set(['finished', 'clean', 'interrupted']);
const missing = new Set(['unknown', 'unavailable', 'none', '']);

export function reading(states: Reading[] | null, entity: string | undefined): string | null {
  const value = entity ? states?.find(item => item.entity_id === entity)?.state.trim() : undefined;
  return value === undefined || missing.has(value.toLowerCase()) ? null : value;
}
export function numeric(states: Reading[] | null, entity: string | undefined): number | null {
  const value = reading(states, entity), number = value === null ? NaN : Number(value);
  return Number.isFinite(number) ? number : null;
}
export const degrees = (value: number, digits = 1) => `${value.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} °C`;
export function duration(minutes: number): string {
  const total = Math.max(1, Math.ceil(minutes)), hours = Math.floor(total / 60);
  return hours ? `${hours} h${total % 60 ? ` ${total % 60} min` : ''}` : `${total} min`;
}
const unavailable: DeviceStatus = { known: false, active: false, attention: false, label: 'Nicht verfügbar', details: [], progress: null, badge: null };

export function deviceStatus(device: SceneDevice, states: Reading[] | null, now = new Date()): DeviceStatus {
  return device.kind === 'speaker' ? speaker(device, states) : device.kind === 'laundry' ? laundry(device, states, now) : coffee(device, states);
}

function laundry({ entities }: SceneDevice, states: Reading[] | null, now: Date): DeviceStatus {
  const state = reading(states, entities.state);
  if (state === null || !laundryStates[state]) return unavailable;
  const active = laundryActive.has(state), details: string[] = [];
  let badge: string | null = null, progress: number | null = null;
  if (active) {
    const phase = reading(states, entities.phase), program = reading(states, entities.program), remaining = numeric(states, entities.remaining), share = numeric(states, entities.progress);
    if (phase && phase !== 'off') details.push(phase);
    if (program && program !== 'off' && program !== phase) details.push(program);
    if (remaining !== null && remaining > 0) {
      badge = duration(remaining);
      details.push(`fertig gegen ${new Date(now.getTime() + remaining * 60000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`);
    }
    if (share !== null) progress = Math.min(100, Math.max(0, share));
  }
  return { known: true, active, attention: laundryAttention.has(state), label: laundryStates[state], details, progress, badge };
}

const speakerStates: Record<string, string> = { playing: 'Spielt', buffering: 'Lädt', paused: 'Pausiert', idle: 'Bereit', on: 'Bereit', off: 'Aus' };
function speaker({ entities }: SceneDevice, states: Reading[] | null): DeviceStatus {
  const item = states?.find(value => value.entity_id === entities.player), label = item && speakerStates[item.state];
  if (!label) return unavailable;
  const active = item.state === 'playing' || item.state === 'buffering', media = item.media;
  return { known: true, active, attention: false, label, details: active || item.state === 'paused' ? [media?.title ?? media?.source, media?.title ? media?.artist : undefined].filter(value => value !== undefined) : [], progress: null, badge: null };
}

const coffeeModes: Record<string, string> = { steam: 'Dampf', 'hot water': 'Heißwasser', grind: 'Mahlen' };
// Without a mode entity, standby is recognised by the target temperature 0.
function coffee({ entities }: SceneDevice, states: Reading[] | null): DeviceStatus {
  const mode = reading(states, entities.mode), current = numeric(states, entities.current), target = numeric(states, entities.target);
  if (mode === null && target === null) return unavailable;
  const active = mode !== null ? !/^(standby|off|aus|0)$/i.test(mode) : target! > 0;
  if (!active) return { known: true, active, attention: false, label: 'Standby', details: [], progress: null, badge: null };
  const details: string[] = [], profile = reading(states, entities.profile);
  const heating = current !== null && target !== null && target > 0 && current < target - 1;
  if (current !== null) details.push(target ? `${degrees(current)} von ${degrees(target)}` : degrees(current));
  const special = mode && coffeeModes[mode.toLowerCase()];
  if (special || profile) details.push(special || profile!);
  return { known: true, active, attention: false, label: heating ? 'Heizt auf' : target && current !== null ? 'Bereit' : 'An', details, progress: heating ? Math.max(0, Math.min(100, (current - 20) / (target - 20) * 100)) : null, badge: current !== null ? degrees(current, 0) : null };
}
