"use client";
import { useEffect, useRef, useState } from 'react';
import { Bot, Droplets, House, ListPlus, MapPin, Pause, Play, Power, SlidersHorizontal, SquareDashed, Volume2, Wind, X, type LucideIcon } from 'lucide-react';
import type { SceneRoom } from '@/lib/dashboard-scene';
import type { DeviceStatus } from '@/lib/dashboard-devices';
import type { VacuumChoice } from '@/lib/home-assistant-vacuum';
import { levelName, robotBusy, robotRooms, type RobotMode } from '@/lib/robot-status';
import type { Rect } from '@/lib/robot-map';
import type { RobotControl } from './use-robot';

const modes: [RobotMode, string, LucideIcon][] = [['custom', 'Je Raum', SlidersHorizontal], ['both', 'Beides', Bot], ['vacuum', 'Saugen', Wind], ['mop', 'Wischen', Droplets]];

function Choices({ robot, repeat = true }: { robot: RobotControl; repeat?: boolean }) {
  const { state, mode, setMode, twice, setTwice, busy } = robot;
  const listed = state?.mode?.options ?? [], names = { custom: 'custom', both: 'vac_and_mop', vacuum: 'vacuum', mop: 'mop' };
  const possible = (key: RobotMode) => listed.length ? listed.includes(names[key]) : key === 'custom' ? false : key === 'both' || (key === 'vacuum' ? state?.water : state?.fan)?.options.includes('off');
  return <><div className="home3d-modes" role="group" aria-label="Reinigungsart">{modes.filter(([key]) => possible(key)).map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={mode === key} disabled={!!busy} onClick={() => setMode(key)}><Icon aria-hidden="true" />{label}</button>)}</div>
    {mode === 'custom' && <p>Saugkraft und Wasser wie in der Roborock-App für jeden Raum eingestellt.</p>}
    {repeat && <label className="home3d-twice"><input type="checkbox" checked={twice} disabled={!!busy} onChange={event => setTwice(event.currentTarget.checked)} />Räume und Bereiche zweimal reinigen</label>}</>;
}

const modeLabel = ({ mode, twice }: RobotControl) => `${modes.find(([key]) => key === mode)![1]}${twice ? ', zweimal' : ''}`;
function Options({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return <button type="button" className={`home3d-icon${open ? ' is-open' : ''}`} aria-expanded={open} aria-label={label} title="Optionen" onClick={onToggle}><SlidersHorizontal aria-hidden="true" /></button>;
}

function Working({ robot, small = false }: { robot: RobotControl; small?: boolean }) {
  const paused = robot.state?.state === 'paused', going = robot.state?.state === 'returning', usable = robot.state?.controllable === true;
  return <div className={`home3d-robot-row${small ? ' is-small' : ''}`}>
    {!going && <button type="button" className="home3d-start" disabled={!usable || (paused && !!robot.busy)} aria-label={paused ? 'Fortsetzen' : 'Pause'} title={paused ? 'Fortsetzen' : 'Pause'} onClick={() => void robot.run({ action: paused ? 'resume' : 'pause' })}>{paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}{!small && (paused ? 'Fortsetzen' : 'Pause')}</button>}
    {!going && <button type="button" className="home3d-stop" disabled={!usable} aria-label="Beenden" title="Beenden" onClick={() => void robot.run({ action: 'dock' })}><House aria-hidden="true" />{!small && 'Beenden'}</button>}
    {going && <button type="button" className="home3d-stop" disabled={!usable} aria-label="Anhalten" title="Anhalten" onClick={() => void robot.run({ action: 'stop' })}><Power aria-hidden="true" />{!small && 'Anhalten'}</button>}
  </div>;
}

const modeName: Record<RobotMode, string> = { custom: 'mit App-Einstellungen', both: 'saugen und wischen', vacuum: 'saugen', mop: 'wischen' };
const jobName = (what: string, robot: RobotControl) => `${what}: ${modeName[robot.mode]}${robot.twice && what !== 'Ganze Wohnung' ? ', zweimal' : ''}`.slice(0, 80);

function Queue({ robot }: { robot: RobotControl }) {
  const queue = robot.state?.queue, usable = robot.state?.controllable === true && !robot.busy;
  if (!queue || (!queue.jobs.length && !queue.hold)) return null;
  return <div className="home3d-queue">
    {queue.jobs.length > 0 && <><strong>Danach</strong><ol>{queue.jobs.map(item => <li key={item.id}><span>{item.label}</span><button type="button" className="home3d-icon" aria-label={`${item.label} aus der Warteschlange nehmen`} disabled={robot.state?.controllable !== true} onClick={() => void robot.run({ action: 'unqueue', id: item.id })}><X aria-hidden="true" /></button></li>)}</ol></>}
    {queue.hold && <p role="status">{queue.hold}</p>}
    {queue.hold && <button type="button" className="home3d-stop" disabled={!usable} onClick={() => void robot.run({ action: 'continue_queue' })}>{queue.jobs.length ? <Play aria-hidden="true" /> : <X aria-hidden="true" />}{queue.jobs.length ? 'Warteschlange fortsetzen' : 'Hinweis schließen'}</button>}
  </div>;
}

export function RoomCleaning({ room, robot, status, alone, onDraw }: { room: SceneRoom; alone: boolean; robot: RobotControl; status: DeviceStatus; onDraw: () => void }) {
  const { state, place, busy, mode, twice } = robot, [open, setOpen] = useState(false);
  if (!status.known) return null;
  const queue = state?.queue ?? null, waiting = queue?.jobs.some(item => item.label.startsWith(`${room.name}:`));
  if (status.active && !alone && !queue) return null;
  const parts = robotRooms(room.name, place?.rooms ?? []), active = status.active, usable = state?.controllable === true && !busy && state.state !== 'error';
  return <li className={`home3d-coffee home3d-robot${active ? ' is-active' : ''}`}>
    <div className="home3d-track">
      <span className={`home3d-icon${active ? ' is-active' : ''}`}><Bot aria-hidden="true" /></span>
      <div><strong><span className="home3d-hidden">{room.name} reinigen</span><span aria-hidden="true">Reinigen</span></strong><small>{busy === 'rooms' ? 'Wird gestartet …' : active && waiting ? 'Kommt danach an die Reihe' : active || status.attention ? status.label : place && !parts.length ? `In der Roborock-App heißt kein Raum „${room.name}“.` : modeLabel(robot)}</small></div>
      {active ? <>{alone && <Working robot={robot} small />}{queue && <button type="button" className="home3d-icon" disabled={!usable || !parts.length} aria-label={`Danach ${room.name} reinigen`} title={`Danach ${room.name} reinigen`} onClick={() => void robot.run({ action: 'queue', label: jobName(room.name, robot), job: { action: 'rooms', rooms: parts, mode, repeat: twice ? 2 : 1 } })}><ListPlus aria-hidden="true" /></button>}</> : <>
        <Options open={open} label={`Optionen für ${room.name} reinigen`} onToggle={() => setOpen(value => !value)} />
        <button type="button" className="home3d-icon" disabled={!usable || !robot.picture} aria-label="Bereich" title="Nur einen Bereich reinigen" onClick={onDraw}><SquareDashed aria-hidden="true" /></button>
        <button type="button" className="home3d-icon is-go" disabled={!usable || !parts.length} aria-label="Raum reinigen" title="Raum reinigen" onClick={() => void robot.run({ action: 'rooms', rooms: parts, mode, repeat: twice ? 2 : 1 })}><Play aria-hidden="true" /></button></>}
    </div>
    {open && !active && <Choices robot={robot} />}
    {alone && robot.error && <p role="alert">{robot.error}</p>}
  </li>;
}

function Level({ label, choice, disabled, onChange }: { label: string; choice: VacuumChoice; disabled: boolean; onChange: (value: string) => void }) {
  if (choice.options.length < 2) return null;
  return <label className="home3d-profile"><span>{label}</span><select value={choice.value ?? ''} disabled={disabled} onChange={event => onChange(event.currentTarget.value)}>{(!choice.value || !choice.options.includes(choice.value)) && <option value={choice.value ?? ''} disabled>{choice.value ? levelName(choice.value) : 'Unbekannt'}</option>}{choice.options.map(option => <option key={option} value={option}>{levelName(option)}</option>)}</select></label>;
}

export function RobotCard({ name, robot, status, aim, map, onMap, onDraw }: { name: string; robot: RobotControl; status: DeviceStatus; aim: object | null; map: boolean; onMap: (shown: boolean) => void; onDraw: () => void }) {
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => { if (aim) card.current?.scrollIntoView({ block: 'nearest' }); }, [aim]);
  const { state, place, busy, mode } = robot, [chosen, setChosen] = useState<number[]>([]), [open, setOpen] = useState(false);
  const usable = state?.controllable === true && !busy, startable = usable && state?.state !== 'error', rooms = place?.rooms ?? [];
  const queue = state?.queue ?? null;
  const picked = chosen.filter(id => rooms.some(room => room.id === id));
  const picks = rooms.length > 0 && <div className="home3d-picks" role="group" aria-label="Räume für die Reinigung">{rooms.map(room => <button key={room.id} type="button" aria-pressed={picked.includes(room.id)} disabled={!usable} onClick={() => setChosen(list => list.includes(room.id) ? list.filter(id => id !== room.id) : [...list, room.id])}>{room.name}</button>)}</div>;
  const job = picked.length ? { action: 'rooms' as const, rooms: picked, mode, repeat: robot.twice ? 2 : 1 } : { action: 'start' as const, mode }, jobRooms = picked.map(id => rooms.find(room => room.id === id)!.name).join(', ') || 'Ganze Wohnung';
  return <li ref={card} className={`home3d-coffee home3d-robot${status.active ? ' is-active' : ''}`}>
    <div className="home3d-track">
      <span className={`home3d-icon${status.active ? ' is-active' : ''}`}><Bot aria-hidden="true" /></span>
      <div><strong>{name}</strong><small>{[busy && !status.active ? 'Befehl wird gesendet …' : status.label, ...status.details, ...(status.known && !status.active ? [modeLabel(robot)] : [])].join(' · ')}</small></div>
      {status.known && <button type="button" className="home3d-icon" aria-label={`${name} suchen, der Roboter meldet sich mit einem Ton`} title="Roboter suchen" disabled={!usable} onClick={() => void robot.run({ action: 'locate' })}><Volume2 aria-hidden="true" /></button>}
      {status.known && <Options open={open} label={`Optionen für ${name}`} onToggle={() => setOpen(value => !value)} />}
    </div>
    {status.progress !== null && <div className="home3d-progress" role="progressbar" aria-label={`${name} Fortschritt`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress)}><i style={{ width: `${status.progress}%` }} /></div>}
    {status.known && <>
      {status.active ? <><Working robot={robot} />{queue && <details className="home3d-more"><summary>Weiteren Auftrag anhängen</summary><Choices robot={robot} />{picks}<button type="button" className="home3d-stop" disabled={!usable} onClick={() => void robot.run({ action: 'queue', label: jobName(jobRooms, robot), job }).then(done => { if (done) setChosen([]); })}><ListPlus aria-hidden="true" />Danach: {jobRooms}</button></details>}</> : <>
        {picks}
        <div className="home3d-robot-row"><button type="button" className="home3d-start" disabled={!startable} onClick={() => void robot.run(job).then(done => { if (done) setChosen([]); })}><Play aria-hidden="true" />{picked.length ? picked.length === 1 ? '1 Raum' : `${picked.length} Räume` : 'Ganze Wohnung'}</button>
          <button type="button" className="home3d-stop" disabled={!startable || !robot.picture} onClick={onDraw}><SquareDashed aria-hidden="true" />Bereich</button>
          {state && state.state !== 'docked' && <button type="button" className="home3d-stop is-slim" disabled={!usable} aria-label="Zur Station" title="Zur Station" onClick={() => void robot.run({ action: 'dock' })}><House aria-hidden="true" /></button>}</div>
      </>}
      <Queue robot={robot} />
      {open && <div className="home3d-options">{!status.active && <Choices robot={robot} />}
        {state && <><Level label="Saugkraft" choice={state.fan} disabled={!usable} onChange={value => void robot.run({ action: 'fan', value })} /><Level label="Wasser" choice={state.water} disabled={!usable} onChange={value => void robot.run({ action: 'water', value })} /><Level label="Wischweg" choice={state.route} disabled={!usable} onChange={value => void robot.run({ action: 'route', value })} /></>}
        {!!place?.routines.length && <div className="home3d-picks" role="group" aria-label="Routinen aus der Roborock-App">{place.routines.map(item => <button key={item.id} type="button" disabled={!startable || robotBusy(state)} onClick={() => void robot.run({ action: 'routine', routine: item.id })}><Play aria-hidden="true" />{item.name}</button>)}</div>}
        <label className="home3d-twice"><input type="checkbox" checked={map} disabled={!robot.picture} onChange={event => onMap(event.currentTarget.checked)} />Karte des Roboters auf dem Boden zeigen</label>
      </div>}
    </>}
    {robot.mapProblem && status.known && <p><MapPin aria-hidden="true" /> {robot.mapProblem} Weg und Bereiche sind deshalb nicht verfügbar.</p>}
    {robot.error && <p role="alert">{robot.error}</p>}
  </li>;
}

export function ZonePanel({ robot, rect, onStart }: { robot: RobotControl; rect: Rect | null; onStart: () => void }) {
  const size = rect && [rect[2] - rect[0], rect[3] - rect[1]], small = !size || Math.min(...size) < .5;
  const meters = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return <div className="home3d-coffee home3d-robot home3d-zone">
    <p aria-live="polite">{!size ? 'Ziehe auf dem Boden ein Rechteck auf.' : small ? 'Der Bereich ist zu klein, mindestens 0,5 × 0,5 m.' : `${meters(size[0])} × ${meters(size[1])} m. An den Ecken kannst du nachziehen.`}</p>
    <Choices robot={robot} />
    <button type="button" className="home3d-start" disabled={small || !!robot.busy || robot.state?.controllable !== true} onClick={onStart}><Play aria-hidden="true" />{robot.busy === 'zone' ? 'Wird gestartet …' : 'Bereich reinigen'}</button>
    {robot.error && <p role="alert">{robot.error}</p>}
  </div>;
}
