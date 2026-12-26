import type { DeviceStatus } from './dashboard-devices.ts';
import type { VacuumState } from './home-assistant-vacuum.ts';
import type { RobotPlan } from './robot-queue.ts';

export type RobotMode = 'both' | 'vacuum' | 'mop' | 'custom';
export type RobotCommand = { action: 'start'; mode?: RobotMode } | { action: 'rooms'; rooms: number[]; mode?: RobotMode; repeat?: number } | { action: 'zone'; zone: { x1: number; y1: number; x2: number; y2: number }; area?: number[]; mode?: RobotMode; repeat?: number } | { action: 'routine'; routine: number } | { action: 'fan' | 'water' | 'route'; value: string } | { action: 'pause' | 'resume' | 'dock' | 'stop' | 'locate' | 'continue_queue' } | { action: 'unqueue'; id: string } | { action: 'queue'; label: string; job: { action: 'start'; mode?: RobotMode } | { action: 'rooms'; rooms: number[]; mode?: RobotMode; repeat?: number } };

const states: Record<string, string> = { cleaning: 'Reinigt', docked: 'In der Station', returning: 'Fährt zur Station', paused: 'Pausiert', idle: 'Wartet', error: 'Störung' };
// Finer wording of the status sensor, where it says more than the state.
const details: Record<string, string> = { segment_cleaning: 'Reinigt Räume', zoned_cleaning: 'Reinigt einen Bereich', spot_cleaning: 'Reinigt eine Stelle', charging: 'Lädt', charging_complete: 'Bereit', washing_the_mop: 'Wäscht den Mopp', going_to_wash_the_mop: 'Fährt zum Moppwaschen', emptying_the_bin: 'Leert den Staubbehälter', going_to_target: 'Fährt zum Ziel', updating: 'Aktualisiert sich', device_offline: 'Offline', charging_problem: 'Lädt nicht', starting: 'Startet', attaching_the_mop: 'Nimmt den Mopp auf', detaching_the_mop: 'Legt den Mopp ab', air_drying_stopping: 'Trocknet den Mopp', mapping: 'Kartiert' };
const problems: Record<string, string> = { low_battery: 'Akku schwach', no_dustbin: 'Staubbehälter fehlt', robot_trapped: 'Steckt fest', robot_tilted: 'Steht schief', wheels_suspended: 'Räder in der Luft', wheels_jammed: 'Räder blockiert', main_brush_jammed: 'Hauptbürste blockiert', side_brush_jammed: 'Seitenbürste blockiert', side_brush_error: 'Seitenbürste prüfen', lidar_blocked: 'Laser verdeckt', bumper_stuck: 'Stoßfänger klemmt', filter_blocked: 'Filter verstopft', strainer_error: 'Filter nass oder verstopft', return_to_dock_fail: 'Findet nicht zur Station', dock: 'Station ohne Strom', clear_water_box_exception: 'Frischwasser leer', clear_water_box_hoare: 'Frischwassertank prüfen', dirty_water_box_hoare: 'Schmutzwassertank prüfen', nogo_zone_detected: 'Steht in einer Sperrzone', invisible_wall_detected: 'Steht an einer virtuellen Wand', cliff_sensor_error: 'Absturzsensor prüfen', robot_on_carpet: 'Steht auf Teppich',
  water_empty: 'Frischwasser leer', waste_water_tank_full: 'Schmutzwasser voll', cleaning_tank_full_or_blocked: 'Reinigungstank voll oder verstopft', dirty_tank_latch_open: 'Schmutzwassertank offen', duct_blockage: 'Luftkanal der Station verstopft' };
const levels: Record<string, string> = { off: 'Aus', quiet: 'Leise', silent: 'Leise', gentle: 'Sanft', balanced: 'Ausgewogen', standard: 'Standard', turbo: 'Turbo', max: 'Max', max_plus: 'Max+', custom: 'Je Raum', smart_mode: 'SmartPlan', low: 'Wenig', mild: 'Mild', medium: 'Mittel', high: 'Viel', intense: 'Intensiv', extreme: 'Extrem', slight: 'Sehr wenig', moderate: 'Mäßig', deep: 'Gründlich', deep_plus: 'Gründlich+', fast: 'Schnell', vac_followed_by_mop: 'Erst saugen, dann wischen', custom_water_flow: 'Eigene Menge', off_raise_main_brush: 'Aus, Bürste oben' };
const readable = (value: string) => value.replaceAll('_', ' ');
export const levelName = (value: string) => levels[value] ?? readable(value);

// "running" stays on while the robot washes its mop or recharges in the middle of a job.
export const robotBusy = (robot: VacuumState | null) => (robot?.values.running === 'on' && robot.state !== 'error') || robot?.state === 'cleaning' || robot?.state === 'returning' || ['washing_the_mop', 'going_to_wash_the_mop'].includes(robot?.values.status ?? '');
export const robotKnown = (robot: VacuumState | null): robot is VacuumState => !!robot && !['unknown', 'unavailable'].includes(robot.state);

export function robotStatus(robot: VacuumState | null): DeviceStatus {
  if (!robotKnown(robot)) return { known: false, active: false, attention: false, label: 'Nicht verfügbar', details: [], progress: null, badge: null };
  const { state, values } = robot, active = robotBusy(robot) || state === 'paused', list: string[] = [];
  const problem = [values.error, values.dock_error].filter(value => value && !['none', 'ok'].includes(value)).map(value => problems[value] ?? readable(value));
  const amount = (value: string | undefined) => value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const share = amount(values.progress), area = amount(values.area), battery = amount(values.battery);
  if (active && area) list.push(`${Math.round(area)} m²`);
  // The robot's own guess; it jumps and says nothing about how much of the room is done, so it is neither a bar nor a badge.
  if (active && share) list.push(`laut Roboter etwa ${Math.round(Math.min(100, share))} %`);
  if (battery !== null) list.push(`Akku ${Math.round(battery)} %`);
  if (!active && values.drying === 'on') list.push('Mopp trocknet');
  // The status sensor may lag behind; a moving robot is never shown as charging.
  const stale = robotBusy(robot) && /^(charging|charging_complete|charging_problem|emptying_the_bin)$/.test(values.status ?? '');
  const label = state === 'paused' || state === 'error' || stale ? states[state] ?? readable(state) : details[values.status] ?? states[state] ?? readable(state);
  return { known: true, active, attention: state === 'error' || problem.length > 0, label: problem[0] ?? label, details: [...(problem.length ? [label] : []), ...problem.slice(1), ...list], progress: null, badge: active && area ? `${Math.round(area)} m²` : null };
}

type Place = { rooms: { id: number; name: string }[]; routines: { id: number; name: string }[] } | null;
/** What a job covers, in words. */
export function planName(plan: Pick<RobotPlan, 'action' | 'rooms' | 'routine'>, place: Place): string {
  if (plan.action === 'start') return 'Ganze Wohnung';
  if (plan.action === 'zone') return 'Bereich';
  if (plan.action === 'routine') return place?.routines.find(item => item.id === plan.routine)?.name ?? 'Routine';
  return [...new Set((plan.rooms ?? []).map(id => place?.rooms.find(room => room.id === id)?.name ?? 'Raum'))].join(', ');
}
/** One line for the overview. */
export function robotLine(status: DeviceStatus, robot: VacuumState | null, place: Place): string {
  const plan = robot?.queue?.plan, waiting = robot?.queue?.jobs.length ?? 0, power = status.details.find(item => item.startsWith('Akku'));
  const cleaning = status.active && plan && robot?.state === 'cleaning' && /^Reinigt/.test(status.label);
  return [cleaning ? `Reinigt ${planName(plan, place)}` : status.label, status.active ? status.badge : status.attention ? null : power, waiting ? `${waiting} ${waiting === 1 ? 'wartet' : 'warten'}` : null].filter(Boolean).join(' · ');
}

const plain = (name: string) => name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const aliases: string[][] = [['bad', 'badezimmer', 'bathroom'], ['arbeitszimmer', 'buro', 'office', 'studyroom', 'study', 'homeoffice'], ['flur', 'diele', 'gang', 'korridor', 'hallway', 'corridor', 'entryway'], ['kuche', 'kitchen'], ['wohnzimmer', 'livingroom'], ['schlafzimmer', 'bedroom', 'masterbedroom']];
// Rooms are found by the name they carry in the Roborock app; one room may consist of several parts.
export function robotRooms(name: string, rooms: { id: number; name: string }[]): number[] {
  const wanted = plain(name), names = aliases.find(list => list.includes(wanted)) ?? [wanted];
  return rooms.filter(room => names.includes(plain(room.name))).map(room => room.id);
}
