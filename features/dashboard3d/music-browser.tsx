"use client";
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Disc3, ListMusic, Mic2, Music, Play, Radio, Search, Shuffle, X, type LucideIcon } from 'lucide-react';
import { browseMedia, readMusic } from '@/lib/dashboard-states';
import type { MediaItem } from '@/lib/home-assistant-media';

type Kind = 'playlist' | 'track' | 'album' | 'artist' | 'radio';
export type StartMusic = (item: MediaItem, options: { shuffle: boolean; owner?: string; radio?: true; within?: string }) => Promise<boolean>;
type Loaded = { key: string; items: MediaItem[] | null; people: string[]; me: string | null; missing: string[] };

const kinds: { id: Kind; name: string; one: string; icon: LucideIcon }[] = [
  { id: 'playlist', name: 'Playlists', one: 'Playlist', icon: ListMusic }, { id: 'track', name: 'Titel', one: 'Titel', icon: Music }, { id: 'album', name: 'Alben', one: 'Album', icon: Disc3 },
  { id: 'artist', name: 'Interpreten', one: 'Interpret', icon: Mic2 }, { id: 'radio', name: 'Radio', one: 'Radiosender', icon: Radio }];
const kindOf = (item: MediaItem) => kinds.find(kind => kind.id === item.kind);

function Cover({ item }: { item: MediaItem }) {
  const [broken, setBroken] = useState(false), Icon = kindOf(item)?.icon ?? Music;
  /* eslint-disable-next-line @next/next/no-img-element -- small covers directly from the music service */
  return <span className={`home3d-cover-art${item.kind === 'artist' ? ' is-round' : ''}`}>{item.image && !broken ? <img src={item.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <Icon aria-hidden="true" />}</span>;
}

// A small music library: own entries first, those of the others marked with their initial and colour.
export function MusicBrowser({ name, entity, onClose, onStart }: { name: string; entity: string; onClose: () => void; onStart: StartMusic }) {
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<Kind>('playlist'), [path, setPath] = useState<MediaItem[]>([]), [attempt, setAttempt] = useState(0);
  const [text, setText] = useState(''), [query, setQuery] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [starting, setStarting] = useState(false), [failed, setFailed] = useState(false), [slow, setSlow] = useState('');
  const parent = path.at(-1), key = JSON.stringify([parent?.id ?? null, parent ? '' : query, parent || query ? '' : kind, attempt]);

  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  useEffect(() => { const timer = setTimeout(() => { const value = text.trim(); setQuery(value.length > 1 ? value : ''); }, 450); return () => clearTimeout(timer); }, [text]);
  useEffect(() => {
    let active = true;
    const request = parent ? browseMedia(entity, parent).then(items => ({ items, people: [], me: null, missing: [] })) : readMusic(entity, query ? { query } : { kind });
    request.then(answer => { if (active) setLoaded({ key, ...answer }); }, () => { if (active) setLoaded({ key, items: null, people: [], me: null, missing: [] }); });
    list.current?.scrollTo(0, 0);
    return () => { active = false; };
  }, [entity, parent, query, kind, key]);

  const current = loaded?.key === key ? loaded : null, items = current?.items ?? [], waiting = starting ? 'start' : current ? '' : key;
  useEffect(() => { if (!waiting) return; const timer = setTimeout(() => setSlow(waiting), 6000); return () => clearTimeout(timer); }, [waiting]);
  const patience = slow === waiting && waiting ? ' Spotify antwortet langsam, das kann bis zu einer Minute dauern.' : '';
  // Accounts without an owner in Music Assistant belong to everyone; marking each entry twice would say nothing.
  const everyone = !parent && (current?.people.length ?? 0) > 1 && items.length > 0 && items.every(item => item.owners?.length === current!.people.length);
  const colour = (person: string) => [...(current?.people ?? [])].sort().indexOf(person) % 2;
  const start = async (item: MediaItem, shuffle = false) => {
    setStarting(true); setFailed(false);
    // Like in other players: a title goes on with its list, a single one with similar music.
    const single = item.kind === 'track' || /:\/\/track\//.test(item.id), list = parent && /:\/\/(playlist|album)\//.test(parent.id) ? parent.id : undefined;
    const owner = item.owners?.[0] ?? parent?.owners?.[0];
    if (await onStart(item, { shuffle, ...(single ? { radio: true, ...(list ? { within: list } : {}) } : {}), ...(owner ? { owner } : {}) })) onClose(); else { setStarting(false); setFailed(true); }
  };
  const row = (item: MediaItem, index: number) => <li key={`${item.id}:${index}`}>
    <button type="button" disabled={starting} onClick={() => item.expand ? setPath(value => [...value, item]) : void start(item)}><Cover item={item} /><span><strong>{item.title}</strong><small>{[query && !parent ? kindOf(item)?.one : undefined, item.artist].filter(Boolean).join(' · ')}</small></span>
      {!everyone && (current?.people.length ?? 0) > 1 && item.owners?.map(owner => <i key={owner} className={`home3d-owner is-${colour(owner)}`} title={`Von ${owner}`}><span aria-hidden="true">{owner.slice(0, 1).toUpperCase()}</span><span className="home3d-hidden">Von {owner}</span></i>)}</button>
    {item.expand && item.play && <button type="button" className="home3d-icon" disabled={starting} aria-label={`${item.title} abspielen`} title="Abspielen" onClick={() => void start(item)}><Play aria-hidden="true" /></button>}
  </li>;
  const section = (title: string | null, entries: MediaItem[]): ReactNode => entries.length > 0 && <section key={title ?? 'all'}>{title && <h3>{title}</h3>}<ul>{entries.map(row)}</ul></section>;

  function results(): ReactNode {
    if (!current) return <p role="status">{query && !parent ? 'Suche läuft …' : 'Wird geladen …'}{patience}</p>;
    if (!current.items) return <p role="alert">{parent ? 'Die Titelliste kam nicht rechtzeitig an. Beim nächsten Versuch geht es oft schneller. Abspielen kann trotzdem gehen.' : 'Music Assistant antwortet gerade nicht.'} <button type="button" className="home3d-button" onClick={() => setAttempt(value => value + 1)}>Erneut laden</button></p>;
    if (!items.length) return <p>{query && !parent ? `Nichts gefunden zu „${query}“.` : 'Hier ist noch nichts gespeichert.'}</p>;
    if (parent) return section(null, items);
    if (query) return kinds.map(group => section(group.name, items.filter(item => item.kind === group.id)));
    if (current.people.length < 2 || everyone) return section(null, items);
    const first = current.me ? items.filter(item => item.owners?.includes(current.me!)) : [], rest = items.filter(item => !first.includes(item));
    const label = kinds.find(item => item.id === kind)!.name;
    return <>{section(`Deine ${label}`, first)}{current.people.filter(person => person !== current.me).map(person => section(`${label} von ${person}`, rest.filter(item => item.owners?.[0] === person)))}</>;
  }

  return <dialog ref={dialog} className="home3d-dialog home3d-picker home3d-music" aria-label={`Musik wählen für ${name}`} onClose={onClose} onCancel={onClose}>
    <header>{parent && <button type="button" className="home3d-icon" aria-label="Zurück" onClick={() => { setPath(value => value.slice(0, -1)); setFailed(false); }}><ArrowLeft aria-hidden="true" /></button>}<div><h2>{parent?.title ?? 'Musik'}</h2><p>Spielt auf {name}</p></div><button type="button" className="home3d-icon" aria-label="Schließen" onClick={onClose}><X aria-hidden="true" /></button></header>
    {parent ? <div className="home3d-play-all"><button type="button" disabled={starting} onClick={() => void start(parent)}><Play aria-hidden="true" />Abspielen</button><button type="button" disabled={starting} onClick={() => void start(parent, true)}><Shuffle aria-hidden="true" />Zufällig</button></div> : <>
      <label className="home3d-search"><Search aria-hidden="true" /><input type="search" value={text} maxLength={100} placeholder="Titel, Interpret oder Playlist" aria-label="Musik suchen" autoComplete="off" enterKeyHint="search" onChange={event => setText(event.currentTarget.value)} /></label>
      {!query && <div className="home3d-kinds" role="group" aria-label="Mediathek">{kinds.map(item => <button key={item.id} type="button" aria-pressed={kind === item.id} onClick={() => setKind(item.id)}>{item.name}</button>)}</div>}</>}
    {failed && <p role="alert">Start nicht bestätigt. Die Musik kann noch verzögert beginnen, bitte kurz warten.</p>}
    {starting && <p role="status">Wird gestartet …{patience}</p>}
    {everyone && !query && kind !== 'radio' && <p role="status">Music Assistant ordnet diese Einträge noch keiner Person zu.</p>}
    {current && current.missing.length > 0 && <p role="status">Nicht abrufbar: Musik von {current.missing.join(' und ')}.</p>}
    <div className="home3d-results" ref={list}>{results()}</div>
  </dialog>;
}
