"use client";
import { useEffect, useRef, useState } from 'react';
import { CloudFog, Coffee, Droplet, Play, Power, Square, type LucideIcon } from 'lucide-react';
import type { CoffeeCommand } from '@/lib/dashboard-states';
import type { CoffeeControls, DeviceStatus } from '@/lib/dashboard-devices';

type Command = CoffeeCommand extends infer T ? T extends { machine: string } ? Omit<T, 'machine'> : never : never;
export type RunCoffee = (command: CoffeeCommand) => Promise<string | null>;
const modes: [string, string, LucideIcon][] = [['Brew', 'Espresso', Coffee], ['Hot Water', 'Heißwasser', Droplet], ['Steam', 'Milchschaum', CloudFog]];

export function CoffeeCard({ name, status, controls, run, aim }: { name: string; status: DeviceStatus; controls: CoffeeControls; run: RunCoffee; aim: object | null }) {
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => { if (aim) card.current?.scrollIntoView({ block: 'nearest' }); }, [aim]);
  const { machine, mode, profile, profiles, running, idle, can } = controls;
  const [busy, setBusy] = useState<Command | null>(null), [stopping, setStopping] = useState(false), [error, setError] = useState('');
  // The question belongs to exactly what was on screen; any change withdraws it.
  const situation = `${mode}|${profile}|${running}`, [asked, setAsked] = useState('');
  const asking = asked === situation && idle && !busy;
  const stopped = useRef(false), [unclear, setUnclear] = useState(false);
  const send = async (command: Command) => {
    if (busy) return;
    setAsked(''); setBusy(command); setError(''); stopped.current = false;
    let problem = await run({ machine, ...command } as CoffeeCommand);
    if (command.action === 'start') {
      // A stop may have overtaken this start on its way to the machine, so stop once more.
      if (stopped.current) problem = await run({ machine, action: 'stop' });
      setUnclear(!!problem);
    }
    setBusy(null); setError(problem ?? '');
  };
  // Stop never waits for another command and never asks.
  const stop = async () => { stopped.current = true; setStopping(true); setError(''); const problem = await run({ machine, action: 'stop' }); setStopping(false); setError(problem ?? ''); if (!problem) setUnclear(false); };
  const on = status.active, locked = !!busy || !idle, water = mode === 'Hot Water';
  const shown = busy && 'mode' in busy ? busy.mode : mode, chosen = busy && 'profile' in busy && busy.profile ? busy.profile : profile;
  const startable = can.start && (water || (mode === 'Brew' && !!profile && profiles.includes(profile)));
  const active = !!running || busy?.action === 'start' || unclear;
  return <li ref={card} className={`home3d-coffee${on ? ' is-active' : ''}`}>
    <div className="home3d-track">
      <span className={`home3d-icon${on ? ' is-active' : ''}`}><Coffee aria-hidden="true" /></span>
      <div><strong>{name}</strong><small>{[running && controls.phase ? `${status.label}: ${controls.phase}` : status.label, ...status.details.filter(detail => detail !== profile)].join(' · ')}</small></div>
      <button type="button" className={`home3d-power${on ? ' is-on' : ''}${busy?.action === 'mode' ? ' is-busy' : ''}`} disabled={!status.known || !!busy} aria-label={`${name} ${on ? 'in Standby schalten' : 'einschalten'}`} onClick={() => void send({ action: 'mode', mode: on ? 'Standby' : 'Brew' })}><Power aria-hidden="true" /></button>
    </div>
    {status.progress !== null && <div className="home3d-progress" role="progressbar" aria-label={`${name} heizt auf`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress)}><i style={{ width: `${status.progress}%` }} /></div>}
    {on && <>
      <div className="home3d-modes" role="group" aria-label={`${name} Funktion`}>{modes.filter(([key]) => controls.steam || key === 'Brew').map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={shown === key} disabled={locked} onClick={() => { if (mode !== key) void send({ action: 'mode', mode: key }); }}><Icon aria-hidden="true" />{label}</button>)}</div>
      <div className="home3d-line">{mode === 'Brew' && <label className="home3d-profile"><span>Profil</span><select value={chosen ?? ''} disabled={locked || !can.profile} onChange={event => void send({ action: 'profile', profile: event.currentTarget.value })}>
        {(!chosen || !profiles.includes(chosen)) && <option value={chosen ?? ''} disabled>{chosen ?? 'Bitte wählen'}</option>}{profiles.map(item => <option key={item}>{item}</option>)}</select></label>}
        {!active && !asking && startable && <button type="button" className="home3d-start" disabled={locked} aria-label={water ? 'Heißwasser starten' : 'Espresso starten'} onClick={() => { setError(''); setAsked(situation); }}><Play aria-hidden="true" />{water ? 'Heißwasser starten' : 'Starten'}</button>}</div>
      {mode === 'Steam' && !running && <p>{status.progress !== null ? 'Heizt für Dampf auf.' : 'Bereit für Milchschaum.'} Den Dampf am Ventil der Maschine öffnen.</p>}
      {active ? can.stop && <button type="button" className="home3d-stop" disabled={stopping} onClick={() => void stop()}><Square aria-hidden="true" />{stopping ? 'Stoppt …' : 'Stopp'}</button>
        : asking && <div className="home3d-ask" role="group" aria-label="Start bestätigen"><p>{water ? 'Ventil offen und Gefäß unter der Düse?' : 'Siebträger eingesetzt und Tasse darunter?'}{status.progress !== null && ' Die Maschine heizt noch auf.'}{controls.low && ' Der Wassertank ist fast leer.'}</p><button type="button" className="home3d-button" onClick={() => setAsked('')}>Abbrechen</button><button type="button" className="home3d-button is-start" onClick={() => void send(water ? { action: 'start', mode: 'Hot Water' } : { action: 'start', mode: 'Brew', profile: profile! })}>Ja, starten</button></div>}
    </>}
    {error && <p role="alert">{error}</p>}
  </li>;
}
