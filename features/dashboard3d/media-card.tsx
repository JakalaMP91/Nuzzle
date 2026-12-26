"use client";
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, Cast, ChevronRight, ListMusic, Pause, Play, Shuffle, SkipBack, SkipForward, Speaker, Volume2, X } from 'lucide-react';
import { browseMedia, type DashboardState, type MediaCommand } from '@/lib/dashboard-states';
import type { MediaItem } from '@/lib/home-assistant-media';
import type { DeviceStatus } from '@/lib/dashboard-devices';
import { MusicBrowser } from './music-browser';
import { useReveal } from './use-reveal';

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

/** single: started outside the library, so only the title itself can be continued elsewhere */
export type Elsewhere = { entity: string; name: string; playing: string; single: boolean };
type Media = ReturnType<typeof useMedia>;

function CoverArt({ player, title }: { player: DashboardState | undefined; title: string | undefined }) {
  const [broken, setBroken] = useState(''), cover = player?.media?.cover;
  /* eslint-disable-next-line @next/next/no-img-element -- private cover, must not pass an image optimizer */
  return <span className="home3d-cover-art">{cover && title && broken !== cover ? <img src={`/api/home-assistant/media?entity=${player!.entity_id}&v=${cover}`} alt="" onError={() => setBroken(cover)} /> : <Speaker aria-hidden="true" />}</span>;
}

function Transport({ name, playing, media: { busy, can, send } }: { name: string; playing: boolean; media: Media }) {
  const skip = can('previous') || can('next');
  return <>
    {skip && <button type="button" disabled={busy || !can('previous')} aria-label={`${name}: vorheriger Titel`} onClick={() => void send({ action: 'previous' })}><SkipBack aria-hidden="true" /></button>}
    {(can('play') || can('pause')) && <button type="button" className={`home3d-play${busy ? ' is-busy' : ''}`} disabled={busy || !can(playing ? 'pause' : 'play')} aria-label={`${name} ${playing ? 'pausieren' : 'abspielen'}`} onClick={() => void send({ action: playing ? 'pause' : 'play' })}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>}
    {skip && <button type="button" disabled={busy || !can('next')} aria-label={`${name}: nächster Titel`} onClick={() => void send({ action: 'next' })}><SkipForward aria-hidden="true" /></button>}
  </>;
}

function Volume({ name, level, media: { busy, can, send } }: { name: string; level: number | undefined; media: Media }) {
  const [draft, setDraft] = useState<number | null>(null), volume = draft ?? level;
  const commit = () => { if (draft === null) return; const value = draft; if (value === level) { setDraft(null); return; } void send({ action: 'volume', volume: value }).then(() => setDraft(null)); };
  if (!can('volume') || volume === undefined) return null;
  return <label><Volume2 aria-hidden="true" /><input type="range" min="0" max="100" value={volume} disabled={busy} style={{ '--fill': `${volume}%` } as CSSProperties} aria-label={`${name} Lautstärke`} aria-valuetext={`${volume} Prozent`} onChange={event => setDraft(Number(event.currentTarget.value))} onPointerUp={commit} onPointerCancel={() => setDraft(null)} onKeyUp={commit} onBlur={commit} /><small>{volume}</small></label>;
}

// Controls for the overview, so nobody has to enter the room of the speaker first.
export function NowPlaying({ name, status, player, run, onOpen }: Props & { onOpen: () => void }) {
  const media = useMedia(player, run), [title, artist] = status.details;
  return <div className="home3d-playing" role="group" aria-label={`Musik auf ${name}`}>
    <button type="button" className="home3d-playing-title" aria-label={`${name}: ${title ?? 'Musik'}, Lautsprecher öffnen`} onClick={onOpen}><CoverArt player={player} title={title} /><span><strong>{media.failed ? 'Hat nicht geantwortet' : title ?? 'Musik'}</strong><small>{[artist, name].filter(Boolean).join(' · ')}</small></span></button>
    <div className="home3d-controls"><Transport name={name} playing={status.active} media={media} /><Volume name={name} level={player?.media?.volume} media={media} /></div>
  </div>;
}

export function MediaCard({ name, status, player, run, aim, elsewhere }: Props & { aim: object | null; elsewhere: Elsewhere[] }) {
  const card = useReveal<HTMLLIElement>(aim);
  const media = useMedia(player, run), { busy, failed, can, send } = media;
  const [picking, setPicking] = useState(false);
  const [title, artist] = status.details, playing = status.active, shuffled = player?.media?.shuffle;
  const usable = status.known && status.label !== 'Aus';
  return <li ref={card} className={`home3d-media${playing ? ' is-playing' : ''}`}>
    <div className="home3d-track">
      <CoverArt player={player} title={title} />
      <div><strong>{title ?? name}</strong><small>{failed ? 'Hat nicht geantwortet. Bitte erneut versuchen.' : title ? [artist, name].filter(Boolean).join(' · ') : status.label}</small></div>
      {can('shuffle') && shuffled !== undefined && usable && <button type="button" className={`home3d-icon home3d-shuffle${shuffled ? ' is-active' : ''}`} disabled={busy} aria-pressed={shuffled} aria-label={`${name} Zufallswiedergabe`} title="Zufallswiedergabe" onClick={() => void send({ action: 'shuffle', shuffle: !shuffled })}><Shuffle aria-hidden="true" /></button>}
      {can('browse') && <button type="button" className="home3d-icon" aria-label={`Musik wählen für ${name}`} title="Musik wählen" onClick={() => setPicking(true)}><ListMusic aria-hidden="true" /></button>}
    </div>
    {!playing && status.known && can('library') && elsewhere.map(source => <button key={source.entity} type="button" className={`home3d-take${busy ? ' is-busy' : ''}`} disabled={busy} onClick={() => void send({ action: 'take', from: source.entity })}><Cast aria-hidden="true" /><span><strong>Musik von {source.name} hierher holen</strong><small>{source.playing}{source.single && ', danach ähnliche Musik'}</small></span></button>)}
    {usable && <div className="home3d-controls"><Transport name={name} playing={playing} media={media} /><Volume name={name} level={player?.media?.volume} media={media} /></div>}
    {picking && player && (can('library') ? <MusicBrowser name={name} entity={player.entity_id} onClose={() => setPicking(false)} onStart={(item, options) => send({ action: 'start', type: item.type, id: item.id, ...options })} />
      : <MediaPicker name={name} entity={player.entity_id} onClose={() => setPicking(false)} onStart={item => send({ action: 'start', type: item.type, id: item.id })} />)}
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
