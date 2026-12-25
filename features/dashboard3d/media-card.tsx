"use client";
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ChevronRight, ListMusic, Music, Pause, Play, SkipBack, SkipForward, Speaker, Volume2, X } from 'lucide-react';
import { browseMedia, type DashboardState, type MediaCommand } from '@/lib/dashboard-states';
import type { MediaItem } from '@/lib/home-assistant-media';
import type { DeviceStatus } from '@/lib/dashboard-devices';

type Command = MediaCommand extends infer T ? T extends { entity_id: string } ? Omit<T, 'entity_id'> : never : never;
export type RunMedia = (command: MediaCommand) => Promise<boolean>;
type Props = { name: string; status: DeviceStatus; player: DashboardState | undefined; run: RunMedia };

// Keeps one command at a time per speaker and reports failures next to it.
function useMedia(player: DashboardState | undefined, run: RunMedia) {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const can = (name: string) => !!player?.controllable && !!player.media?.can.includes(name);
  const send = async (command: Command) => {
    if (busy || !player) return false;
    setBusy(true); setFailed(false);
    const done = await run({ entity_id: player.entity_id, ...command } as MediaCommand);
    setBusy(false); setFailed(!done); return done;
  };
  return { busy, failed, can, send };
}

export function NowPlaying({ name, status, player, run, onOpen }: Props & { onOpen: () => void }) {
  const { busy, failed, can, send } = useMedia(player, run);
  return <div className="home3d-playing"><button type="button" onClick={onOpen}><Music aria-hidden="true" /><span>{failed ? 'Hat nicht geantwortet' : status.details[0] ?? 'Musik'}</span><b>{name}</b></button>
    {can('pause') && <button type="button" disabled={busy} aria-label={`${name} pausieren`} onClick={() => void send({ action: 'pause' })}><Pause aria-hidden="true" /></button>}</div>;
}

export function MediaCard({ name, status, player, run, aim }: Props & { aim: object | null }) {
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => { if (aim) card.current?.scrollIntoView({ block: 'nearest' }); }, [aim]);
  const { busy, failed, can, send } = useMedia(player, run);
  const [draft, setDraft] = useState<number | null>(null), [picking, setPicking] = useState(false), [broken, setBroken] = useState('');
  const media = player?.media, [title, artist] = status.details, playing = status.active, volume = draft ?? media?.volume;
  const commit = () => { if (draft === null) return; const value = draft; if (value === media?.volume) { setDraft(null); return; } void send({ action: 'volume', volume: value }).then(() => setDraft(null)); };
  const cover = media?.cover && title && broken !== media.cover ? `/api/home-assistant/media?entity=${player!.entity_id}&v=${media.cover}` : null;
  const skip = can('previous') || can('next'), usable = status.known && status.label !== 'Aus';
  return <li ref={card} className={`home3d-media${playing ? ' is-playing' : ''}`}>
    <div className="home3d-track">
      {/* eslint-disable-next-line @next/next/no-img-element -- private cover, must not pass an image optimizer */}
      <span className="home3d-cover-art">{cover ? <img src={cover} alt="" onError={() => setBroken(media!.cover!)} /> : <Speaker aria-hidden="true" />}</span>
      <div><strong>{title ?? name}</strong><small>{failed ? 'Hat nicht geantwortet. Bitte erneut versuchen.' : title ? [artist, name].filter(Boolean).join(' · ') : status.label}</small></div>
      {can('browse') && <button type="button" className="home3d-icon" aria-label={`Musik wählen für ${name}`} title="Musik wählen" onClick={() => setPicking(true)}><ListMusic aria-hidden="true" /></button>}
    </div>
    {usable && <div className="home3d-controls">
      {skip && <button type="button" disabled={busy || !can('previous')} aria-label="Vorheriger Titel" onClick={() => void send({ action: 'previous' })}><SkipBack aria-hidden="true" /></button>}
      {(can('play') || can('pause')) && <button type="button" className={`home3d-play${busy ? ' is-busy' : ''}`} disabled={busy || !can(playing ? 'pause' : 'play')} aria-label={`${name} ${playing ? 'pausieren' : 'abspielen'}`} onClick={() => void send({ action: playing ? 'pause' : 'play' })}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>}
      {skip && <button type="button" disabled={busy || !can('next')} aria-label="Nächster Titel" onClick={() => void send({ action: 'next' })}><SkipForward aria-hidden="true" /></button>}
      {can('volume') && volume !== undefined && <label><Volume2 aria-hidden="true" /><input type="range" min="0" max="100" value={volume} disabled={busy} style={{ '--fill': `${volume}%` } as CSSProperties} aria-label={`${name} Lautstärke`} aria-valuetext={`${volume} Prozent`} onChange={event => setDraft(Number(event.currentTarget.value))} onPointerUp={commit} onPointerCancel={() => setDraft(null)} onKeyUp={commit} onBlur={commit} /><small>{volume}</small></label>}
    </div>}
    {picking && player && <MediaPicker name={name} entity={player.entity_id} onClose={() => setPicking(false)} onStart={item => send({ action: 'start', type: item.type, id: item.id })} />}
  </li>;
}

function MediaPicker({ name, entity, onClose, onStart }: { name: string; entity: string; onClose: () => void; onStart: (item: MediaItem) => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [path, setPath] = useState<MediaItem[]>([]), [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; items: MediaItem[] | null } | null>(null);
  const [starting, setStarting] = useState(false), [failed, setFailed] = useState(false);
  const parent = path.at(-1), key = `${path.length}:${parent?.id ?? ''}:${attempt}`;
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  useEffect(() => { let active = true; browseMedia(entity, parent).then(items => { if (active) setLoaded({ key, items }); }, () => { if (active) setLoaded({ key, items: null }); }); return () => { active = false; }; }, [entity, parent, key]);
  const current = loaded?.key === key ? loaded : null;
  const start = async (item: MediaItem) => { setStarting(true); setFailed(false); if (await onStart(item)) onClose(); else { setStarting(false); setFailed(true); } };
  return <dialog ref={dialog} className="home3d-dialog home3d-picker" aria-label={`Musik wählen für ${name}`} onClose={onClose} onCancel={onClose}>
    <header>{parent && <button type="button" className="home3d-icon" aria-label="Zurück" onClick={() => setPath(value => value.slice(0, -1))}><ArrowLeft aria-hidden="true" /></button>}<div><h2>{parent?.title ?? 'Musik wählen'}</h2><p>Spielt auf {name}</p></div><button type="button" className="home3d-icon" aria-label="Schließen" onClick={onClose}><X aria-hidden="true" /></button></header>
    {failed && <p role="alert">Wiedergabe nicht gestartet. Bitte erneut versuchen.</p>}
    {!current ? <p role="status">Auswahl wird geladen …</p> : !current.items ? <p role="alert">Die Auswahl ist gerade nicht erreichbar. <button type="button" className="home3d-button" onClick={() => setAttempt(value => value + 1)}>Erneut laden</button></p> : !current.items.length ? <p>Hier ist nichts gespeichert.</p> :
      <ul>{current.items.map((item, index) => <li key={`${item.id}:${index}`}><button type="button" disabled={starting} onClick={() => item.expand ? setPath(value => [...value, item]) : void start(item)}>{item.expand ? <ListMusic aria-hidden="true" /> : <Play aria-hidden="true" />}<span>{item.title}</span>{item.expand && <ChevronRight aria-hidden="true" />}</button>{item.expand && item.play && <button type="button" className="home3d-icon" disabled={starting} aria-label={`${item.title} abspielen`} onClick={() => void start(item)}><Play aria-hidden="true" /></button>}</li>)}</ul>}
  </dialog>;
}
