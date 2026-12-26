"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowLeft, Bot, ChevronDown, Cloud, CloudFog, CloudHail, CloudLightning, CloudRain, CloudSnow, CloudSun, Coffee, Droplets, Lamp, LampCeiling, LampDesk, Lightbulb, LightbulbOff, Link2, Maximize, Moon, MoonStar, Power, RectangleHorizontal, Settings2, Sparkles, Speaker, Star, Sun, SunMoon, Tv, Utensils, WashingMachine, Wind, X, type LucideIcon } from 'lucide-react';
import type { SceneDevice, SceneInfo, SceneLamp, SceneRoom } from '@/lib/dashboard-scene';
import { daylight } from '@/lib/dashboard-view';
import { weatherText } from '@/lib/weather';
import { coffeeControls, degrees, deviceStatus, numeric, type DeviceStatus } from '@/lib/dashboard-devices';
import { nonOverlappingMarkers } from '@/lib/dashboard-marker-visibility';
import type { DashboardAnchor } from '@/lib/dashboard-anchors';
import { createApartmentEngine, type ApartmentEngine, type EngineFrame, type Insets } from './apartment-engine';
import { loadApartment } from './load-model';
import { CoffeeCard, type RunCoffee } from './coffee-card';
import { MediaCard, NowPlaying, type RunMedia } from './media-card';
import { LocateButton, RobotChip, RobotPanel, RoomCleaning, ZonePanel } from './robot-card';
import { trailCanvas, useRobot } from './use-robot';
import { robotBusy, robotRooms, robotStatus } from '@/lib/robot-status';
import type { RobotPlan } from '@/lib/robot-queue';
import { robotWay, type Rect } from '@/lib/robot-map';
import type { DashboardState } from '@/lib/dashboard-states';
import { reveal, useReveal } from './use-reveal';
import './apartment.css';

export type LampState = DashboardState;
type LampView = Omit<SceneLamp, 'entity' | 'link'> & { label: string; entity: string | null; link?: string; on: boolean; known: boolean; switchable: boolean; brightness?: number; canDim: boolean; busy: boolean };
type DeviceView = SceneDevice & { status: DeviceStatus };
type Mood = 'auto' | 'day' | 'night';
const icons: Record<string, LucideIcon> = { bulb: Lightbulb, bar: RectangleHorizontal, tv: Tv, string: Sparkles, pendant: LampCeiling, tube: RectangleHorizontal, mirror: Lightbulb, table: LampDesk, star: Star };
const deviceIcons: Record<string, LucideIcon> = { washer: WashingMachine, dryer: Wind, dishwasher: Utensils, coffee: Coffee, speaker: Speaker, robot: Bot };
const weatherIcons: Record<string, LucideIcon> = { 'clear-night': Moon, sunny: Sun, partlycloudy: CloudSun, fog: CloudFog, hail: CloudHail, lightning: CloudLightning, 'lightning-rainy': CloudLightning, pouring: CloudRain, rainy: CloudRain, snowy: CloudSnow, 'snowy-rainy': CloudSnow, windy: Wind, 'windy-variant': Wind };
const moodKey = 'nuzzle-dashboard-mood', sheetKey = 'nuzzle-dashboard-sheet';
// Share of the stage covered by the panel on a phone; the stylesheet holds the same standard size.
const standardSheet = .46, tallSheet = .85, lowSheet = .2;
const nextMood: Record<Mood, Mood> = { auto: 'day', day: 'night', night: 'auto' };
const moodLabel: Record<Mood, string> = { auto: 'Licht nach Tageszeit', day: 'Tagansicht', night: 'Nachtansicht' };
const percent = (brightness: number) => Math.max(1, Math.round(brightness / 255 * 100));

type Props = {
  file: File; info: SceneInfo; anchors: DashboardAnchor[]; states: LampState[] | null; pending: string[]; blocked: boolean; notice: ReactNode;
  onSwitch: (entities: string[], on: boolean) => void; onBrightness: (entities: string[], value: number) => void;
  onLink: (entity: string, partner: string | null, name: string) => Promise<boolean>; onMedia: RunMedia; onCoffee: RunCoffee;
  onAssign: (entity: string, spot: Pick<SceneLamp, 'id' | 'position'> | null, name?: string) => Promise<boolean>; onSettings: () => void;
};

export default function ApartmentStage({ file, info, anchors, states, pending, blocked, notice, onSwitch, onBrightness, onAssign, onLink, onMedia, onCoffee, onSettings }: Props) {
  const host = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), dock = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const engine = useRef<ApartmentEngine | null>(null);
  const markers = useRef(new Map<string, HTMLElement>());
  const points = useRef(new Map<string, { x: number; y: number }>());
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed' | 'lost'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  // Linked lamps that are operated one by one until the room is left.
  const [split, setSplit] = useState<string[]>([]);
  // Device whose card is brought into view after tapping it.
  const [aim, setAim] = useState<{ id: string } | null>(null);
  const [setup, setSetup] = useState(false);
  // Area drawn for the robot; room is null when it started from the robot itself.
  const [zone, setZone] = useState<{ room: string | null; rect: Rect | null } | null>(null);
  // The robot belongs to the whole home; its panel opens over the overview and rooms can be picked in the model.
  const [steering, setSteering] = useState(false), [picked, setPicked] = useState<number[]>([]);
  const [robotMap, setRobotMap] = useState(false);
  const [goodNight, setGoodNight] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood>(() => { try { const value = localStorage.getItem(moodKey); return value === 'day' || value === 'night' ? value : 'auto'; } catch { return 'auto'; } });
  const [sheet, setSheet] = useState<number | null>(() => { try { const value = Number(localStorage.getItem(sheetKey)); return value >= lowSheet && value <= tallSheet ? value : null; } catch { return null; } });
  const pull = useRef<{ id: number; y: number; height: number; next: number | null; moved: boolean } | null>(null);
  const [sun, setSun] = useState(() => daylight(new Date()));
  const light = mood === 'day' ? 1 : mood === 'night' ? 0 : sun;

  const lamps = useMemo<LampView[]>(() => info.lamps.map(lamp => {
    const anchor = anchors.find(item => item.spot === lamp.id), state = anchor && states?.find(item => item.entity_id === anchor.entity_id);
    const known = state?.state === 'on' || state?.state === 'off';
    return { ...lamp, label: anchor?.name ?? lamp.name, entity: anchor?.entity_id ?? null, link: anchor?.link, on: state?.state === 'on', known, switchable: known && state?.controllable === true && !blocked, brightness: state?.brightness, canDim: state?.can_dim === true, busy: !!anchor && pending.includes(anchor.entity_id) };
  }), [info, anchors, states, pending, blocked]);
  const station = info.devices?.find(device => device.kind === 'vacuum') ?? null, robot = useRobot(info, station?.position ?? null);
  const robotState = robot?.state ?? null, picture = robot?.picture ?? null, live = robot?.live ?? null, robotAt = live ?? picture?.at ?? null;
  const devices = useMemo<DeviceView[]>(() => (info.devices ?? []).map(device => device.kind === 'vacuum' ? { ...device, position: [device.position[0] + .2, .76, device.position[2] - .1] as DeviceView['position'], status: robotStatus(robotState) } : { ...device, status: deviceStatus(device, states) }), [info, states, robotState]);
  const cleaner = devices.find(device => device.kind === 'vacuum') ?? null;
  const robotPlaces = robot?.place?.rooms, robotPlan = robot?.state?.queue?.plan ?? null, waitingJobs = robot?.state?.queue?.jobs;
  // Frames on the floor: what is cleaned now, what follows and what is being picked.
  const floorPlan = useMemo(() => {
    const parts = info.rooms.map(item => ({ rect: item.rect as Rect, ids: robotRooms(item.name, robotPlaces ?? []) })), inset = ([x0, z0, x1, z1]: Rect): Rect => [x0 + .04, z0 + .04, x1 - .04, z1 - .04];
    const rects = (job: Pick<RobotPlan, 'action' | 'rooms' | 'area'>): Rect[] => job.action === 'zone' ? job.area ? [job.area as Rect] : [] : job.action === 'routine' ? [] : parts.filter(part => job.action === 'start' || part.ids.some(id => job.rooms?.includes(id))).map(part => inset(part.rect));
    const chosen = steering && picked.length ? rects({ action: 'rooms', rooms: picked }) : [];
    return { now: robotPlan ? rects(robotPlan) : chosen, next: [...(waitingJobs ?? []).flatMap(item => rects(item.job)), ...(robotPlan ? chosen : [])] };
  }, [info, robotPlaces, robotPlan, waitingJobs, steering, picked]);
  const planKey = JSON.stringify(floorPlan);
  const turnOf = (name: string): 'now' | number | null => {
    const ids = robotRooms(name, robotPlaces ?? []), here = (rooms?: number[]) => rooms?.some(id => ids.includes(id)) === true;
    if (here(robotPlan?.rooms)) return 'now';
    const index = (waitingJobs ?? []).findIndex(item => here(item.job.rooms)); return index < 0 ? null : index + 1;
  };
  function pick(id: string) {
    const ids = robotRooms(info.rooms.find(item => item.id === id)?.name ?? '', robotPlaces ?? []);
    if (ids.length) setPicked(list => ids.every(part => list.includes(part)) ? list.filter(part => !ids.includes(part)) : [...new Set([...list, ...ids])]);
  }
  const player = (device: DeviceView) => states?.find(item => item.entity_id === device.entities.player);
  // Speakers playing the same title in a group count once.
  const sources = devices.filter(device => { const state = player(device); return device.kind === 'speaker' && state?.state === 'playing' && state.controllable && (state.media?.can.includes('queue') || state.media?.can.includes('title')); })
    .map(device => ({ entity: device.entities.player, name: device.name, playing: player(device)!.media!.title ?? 'Musik', single: !player(device)!.media!.can.includes('queue'), title: JSON.stringify([player(device)!.media!.title, player(device)!.media!.artist]) })).filter((source, index, all) => all.findIndex(other => other.title === source.title) === index);
  // Paused music stays in the overview, so it can be resumed from there.
  const activity = devices.filter(device => device.kind !== 'vacuum' && (device.status.active || device.status.attention || (device.kind === 'speaker' && player(device)?.state === 'paused')));
  const partners = (lamp: LampView) => lamp.link && !split.includes(lamp.link) ? lamps.filter(item => item.entity && item.link === lamp.link && item.room === lamp.room) : [lamp];
  const room = info.rooms.find(item => item.id === focus) ?? null;
  const connected = lamps.filter(lamp => lamp.entity);
  const lit = connected.filter(lamp => lamp.on).length, dousable = connected.some(lamp => lamp.on && lamp.switchable);
  if (goodNight && !pending.length) setGoodNight(false);

  function toggle(lamp: LampView, group = partners(lamp)) {
    const usable = group.filter(item => item.entity && item.switchable), on = !usable.some(item => item.on);
    const list = usable.filter(item => item.on !== on).map(item => item.entity!);
    if (list.length && !pending.length) onSwitch(list, on);
  }
  function switchRoom(id: string | null, on: boolean) { const list = lamps.filter(lamp => (!id || lamp.room === id) && lamp.entity && lamp.switchable && lamp.on !== on).map(lamp => lamp.entity!); if (list.length && !pending.length) onSwitch(list, on); }

  const place = (frame: EngineFrame) => {
    const {focus: active, lamps: current, devices: machines, setup: arranging, zone: drawn, steering: robotOpen} = latest.current;
    const close = active || arranging || frame.pixelsPerMeter > 52;
    const width = host.current?.clientWidth ?? 0, height = host.current?.clientHeight ?? 0;
    const boxes = [];
    for (const lamp of current) {
      const element = markers.current.get(lamp.id); if (!element) continue;
      const at = frame.project(lamp.position), inside = at.front && at.x > -20 && at.y > -20 && at.x < width + 20 && at.y < height + 20;
      const shown = inside && !drawn && !robotOpen && (lamp.entity || arranging) && (!active || lamp.room === active);
      element.hidden = !shown; element.classList.toggle('is-dot', !close);
      element.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
      if (shown && close) { points.current.set(lamp.id, at); boxes.push({ id: lamp.id, x: at.x, y: at.y, width: 40, height: 40, depth: lamp.on ? 0 : 1 }); } else points.current.delete(lamp.id);
    }
    for (const device of machines) {
      const element = markers.current.get(`device:${device.id}`); if (!element) continue;
      const at = frame.project(device.position), lively = device.status.active || device.status.attention;
      element.hidden = !at.front || arranging || !!drawn || (robotOpen && device.kind !== 'vacuum') || (!!active && device.room !== active);
      element.classList.toggle('is-dot', !close || (!active && !lively)); element.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
      if (!element.hidden && at.x > 0 && at.y > 0 && at.x < width && at.y < height) points.current.set(`device:${device.id}`, at); else points.current.delete(`device:${device.id}`);
      if (!element.hidden && close && !active && lively) boxes.push({ id: `device:${device.id}`, x: at.x, y: at.y, width: 46, height: 46, depth: -.5 });
    }
    for (const item of info.rooms) {
      const element = markers.current.get(`room:${item.id}`); if (!element) continue;
      const at = frame.project([(item.rect[0] + item.rect[2]) / 2, .05, (item.rect[1] + item.rect[3]) / 2]);
      element.hidden = !!active || !!drawn || !at.front; element.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
      if (!element.hidden) boxes.push({ id: `room:${item.id}`, x: at.x, y: at.y, width: item.name.length * 7 + 18, height: 22, depth: -1 });
    }
    // In the overview names come first and crowded markers shrink to dots; inside a room all stay usable.
    if (!active) { const free = nonOverlappingMarkers(boxes); for (const box of boxes) if (!free.has(box.id) && !box.id.startsWith('room:')) { markers.current.get(box.id)?.classList.add('is-dot'); if (!box.id.startsWith('device:')) points.current.delete(box.id); } }

  };
  const tap = (x: number, y: number, under: () => string | null, robotSpot: { x: number; y: number } | null) => {
    const {lamps: current, devices: machines, focus: active, setup: arranging} = latest.current, away = (at: { x: number; y: number }) => Math.hypot(at.x - x, at.y - y);
    const hit = current.map(lamp => ({lamp, at: points.current.get(lamp.id)})).filter(item => item.at).map(item => ({lamp: item.lamp, distance: Math.hypot(item.at!.x - x, item.at!.y - y)})).sort((a, b) => a.distance - b.distance)[0];
    // Devices lead to their controls; small dots need a closer tap, so the room around them stays reachable.
    const machine = arranging || latest.current.steering ? undefined : machines.flatMap(device => { const at = points.current.get(`device:${device.id}`), figure = device.kind === 'vacuum' && robotSpot ? robotSpot : null, reach = markers.current.get(`device:${device.id}`)?.classList.contains('is-dot') ? 14 : 26;
      return [...(at && away(at) < reach ? [{ device, distance: away(at) }] : []), ...(figure && away(figure) < 22 ? [{ device, distance: away(figure) }] : [])]; }).sort((a, b) => a.distance - b.distance)[0];
    if (machine && (!hit || machine.distance < hit.distance)) { openDevice(machine.device); return; }
    if (hit && hit.distance < 26) { if (arranging) setEditing(hit.lamp.id); else toggle(hit.lamp); return; }
    const target = under();
    if (latest.current.steering) { if (target) pick(target); else open(null); return; }
    if (target && target !== active) open(target); else if (!target && active) open(null);
  };
  const leave = () => { if (!zone) open(null); };
  const latest = useRef({ focus, lamps, devices, setup, zone, steering, place, tap, light, leave });
  useLayoutEffect(() => { latest.current = { focus, lamps, devices, setup, zone, steering, place, tap, light, leave }; });

  const insets = (): Insets => {
    const base = host.current?.getBoundingClientRect(), side = panel.current?.getBoundingClientRect(), bar = dock.current?.getBoundingClientRect();
    const result = { top: 60, right: 12, bottom: 12, left: 12 };
    if (!base) return result;
    if (side) { if (side.width < base.width * .7) result.right = base.right - side.left + 12; else result.bottom = Math.min(base.bottom - side.top + 12, base.height * .68); }
    else if (bar) result.bottom = base.bottom - bar.top + 10;
    return result;
  };

  useEffect(() => {
    const container = host.current; if (!container) return;
    let cancelled = false, created: ApartmentEngine | null = null;
    loadApartment(file, info).then(({gltf, textures}) => {
      if (cancelled) { textures.forEach(texture => texture.dispose()); return; }
      created = createApartmentEngine({ container, gltf, info, textures, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, insets: insets(),
        onFrame: frame => latest.current.place(frame), onTap: (...args) => latest.current.tap(...args), onMoved: setMoved, onLeave: () => latest.current.leave(), onLost: () => setPhase('lost') });
      engine.current = created;
      created.setMood(latest.current.light, true); created.setLamps(latest.current.lamps.map(lampLevel), true); created.start(); setPhase('ready');
    }).catch(() => { if (!cancelled) setPhase('failed'); });
    return () => { cancelled = true; engine.current = null; created?.dispose(); };
  }, [file, info, attempt]);
  useEffect(() => { engine.current?.setLamps(lamps.map(lampLevel)); }, [lamps]);
  useEffect(() => { engine.current?.refresh(); }, [devices, steering]);
  const drawingNow = !!zone;
  useEffect(() => { if (phase !== 'ready') return; const { now, next } = JSON.parse(planKey) as { now: Rect[]; next: Rect[] }; engine.current?.setPlan(drawingNow ? [] : now, drawingNow ? [] : next); }, [phase, planKey, drawingNow]);
  useEffect(() => { engine.current?.setMood(light); }, [light]);
  const running = robotBusy(robotState) || robotState?.state === 'paused', dockAt = station?.position, stillDocked = robotState?.state === 'docked';
  useEffect(() => { if (phase === 'ready') engine.current?.setRobot(stillDocked && dockAt ? { x: dockAt[0], z: dockAt[2] } : robotAt, running, picture && !live ? from => robotWay(picture.image, picture.fit, from, stillDocked && dockAt ? { x: dockAt[0], z: dockAt[2] } : robotAt ?? from) : undefined, !!live); }, [phase, picture, live, robotAt, running, stillDocked, dockAt]);
  // The path belongs to the current run; afterwards it only appears together with the map.
  useEffect(() => { if (phase === 'ready') engine.current?.setTrail(picture && (running || robotMap) ? { canvas: trailCanvas(picture, robotMap), fit: picture.fit, whole: robotMap, at: picture.at } : null); }, [phase, picture, running, robotMap]);
  function open(id: string | null) { stopDrawing(); setSplit([]); setAim(null); setSteering(false); setPicked([]); setFocus(id); }
  function steer() { open(null); setSetup(false); setSteering(true); }
  function stopDrawing() { if (!zone) return; engine.current?.draw(null); setZone(null); }
  function draw(target: string | null) { engine.current?.draw(rect => setZone(value => value && { ...value, rect })); setZone({ room: target, rect: null }); setFocus(target); }
  function endDrawing() { const back = zone?.room ?? null; stopDrawing(); setFocus(back); setSteering(!back); }
  function openDevice(device: DeviceView) { if (device.kind === 'vacuum') { steer(); return; } if (device.room !== focus) open(device.room); setAim({ id: device.id }); }
  useEffect(() => { engine.current?.show(focus, insets()); }, [focus, setup, drawingNow, steering]);
  useEffect(() => { const timer = setInterval(() => setSun(daylight(new Date())), 300000); return () => clearInterval(timer); }, []);
  useEffect(() => { try { localStorage.setItem(moodKey, mood); } catch { /* The choice then lasts for this visit only. */ } }, [mood]);

  function resize(next: number | null) {
    setSheet(next); try { if (next === null) localStorage.removeItem(sheetKey); else localStorage.setItem(sheetKey, String(next)); } catch { /* The size then lasts for this visit only. */ }
    requestAnimationFrame(() => engine.current?.fit(insets()));
  }
  // The bar and the empty part of the header pull the panel; buttons in the header stay buttons.
  const grip = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const height = panel.current?.offsetHeight ?? 0, above = event.currentTarget.tagName === 'HEADER' && (event.target as Element).closest('button');
      if (above || !event.isPrimary || event.button || !matchMedia('(max-width: 700px)').matches) return;
      pull.current = { id: event.pointerId, y: event.clientY, height, next: sheet, moved: false }; event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const held = pull.current, full = stage.current?.clientHeight ?? 0; if (!held || held.id !== event.pointerId || !full) return;
      if (Math.abs(event.clientY - held.y) > 5) held.moved = true;
      if (held.moved) { held.next = Math.min(tallSheet, Math.max(lowSheet, (held.height + held.y - event.clientY) / full)); setSheet(held.next); }
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const held = pull.current; if (!held || held.id !== event.pointerId) return; pull.current = null;
      if (held.moved) resize(held.next); else if (event.currentTarget.tagName !== 'HEADER') resize((sheet ?? standardSheet) > standardSheet ? null : tallSheet);
    },
    onPointerCancel() { const held = pull.current; pull.current = null; if (held?.moved) resize(held.next); },
  };
  const bar = <div className="home3d-grip" role="separator" aria-orientation="horizontal" tabIndex={0} aria-label="Größe des Bedienbereichs" aria-valuemin={lowSheet * 100} aria-valuemax={tallSheet * 100} aria-valuenow={Math.round((sheet ?? standardSheet) * 100)} {...grip}
    onKeyDown={event => { const step = event.key === 'ArrowUp' ? .1 : event.key === 'ArrowDown' ? -.1 : 0; if (step) { event.preventDefault(); resize(Math.min(tallSheet, Math.max(lowSheet, (sheet ?? standardSheet) + step))); } else if (event.key === 'Enter') resize(null); }} />;

  function key(event: KeyboardEvent) {
    const steps: Record<string, () => void> = { ArrowLeft: () => engine.current?.orbit(-.2, 0), ArrowRight: () => engine.current?.orbit(.2, 0), ArrowUp: () => engine.current?.orbit(0, -.15), ArrowDown: () => engine.current?.orbit(0, .15), '+': () => engine.current?.zoom(.8), '-': () => engine.current?.zoom(1.25), Escape: () => zone ? endDrawing() : open(null) };
    if (event.target === event.currentTarget && steps[event.key]) { event.preventDefault(); steps[event.key](); }
  }
  const MoodIcon = mood === 'auto' ? SunMoon : mood === 'day' ? Sun : Moon;
  const edited = lamps.find(lamp => lamp.id === editing) ?? null;
  const row = (lamp: LampView) => <LampRow key={lamp.id} lamp={lamp} busy={!!pending.length} onToggle={() => toggle(lamp, [lamp])} onBrightness={value => lamp.entity && onBrightness([lamp.entity], value)} onEdit={() => setEditing(lamp.id)} setup={setup} />;
  function roomRows(list: LampView[]) {
    return list.map(lamp => {
      const group = lamp.link ? list.filter(item => item.entity && item.link === lamp.link) : [];
      if (group.length < 2) return row(lamp);
      if (group[0] !== lamp) return null;
      const apart = split.includes(lamp.link!), lit = group.filter(item => item.on), dimmable = lit.length > 0 && lit.every(item => item.canDim && item.brightness !== undefined);
      const joined: LampView = { ...lamp, id: `link:${lamp.link}`, label: lamp.link!, on: lit.length > 0, known: group.every(item => item.known), switchable: group.some(item => item.switchable), canDim: dimmable, brightness: dimmable ? Math.max(...lit.map(item => item.brightness!)) : undefined, busy: group.some(item => item.busy) };
      return <li key={joined.id} className={`home3d-link${apart ? ' is-apart' : ''}`}><ul><LampRow lamp={joined} note={lit.length && lit.length < group.length ? `${lit.length} von ${group.length} an` : undefined} busy={!!pending.length} setup={false} onEdit={() => {}} onToggle={() => toggle(lamp, group)} onBrightness={value => onBrightness(lit.map(item => item.entity!), value)}
        extra={<button type="button" className="home3d-split" aria-expanded={apart} aria-label={`${lamp.link} ${apart ? 'wieder gemeinsam schalten' : 'einzeln schalten'}`} onClick={event => { const item = event.currentTarget.closest('.home3d-link'); if (!apart) requestAnimationFrame(() => reveal(item)); setSplit(value => apart ? value.filter(item => item !== lamp.link) : [...value, lamp.link!]); }}><Link2 aria-hidden="true" /><ChevronDown aria-hidden="true" /></button>} />{apart && group.map(row)}</ul></li>;
    });
  }

  return <div ref={stage} className={`home3d ${light < .5 ? 'is-night' : 'is-day'}${zone ? ' is-drawing' : ''}`}>
    <div className="home3d-view" ref={host} tabIndex={0} role="application" aria-label="3D-Ansicht der Wohnung. Pfeiltasten drehen, Plus und Minus zoomen." onKeyDown={key} />
    <div className="home3d-markers">
      {info.rooms.map(item => <button key={item.id} type="button" className="home3d-room-tag" hidden ref={node => { if (node) markers.current.set(`room:${item.id}`, node); else markers.current.delete(`room:${item.id}`); }} onClick={() => steering ? pick(item.id) : open(item.id)}><span className={turnOf(item.name) ? 'is-planned' : undefined}>{turnOf(item.name) === 'now' ? <Bot aria-label="Wird gereinigt:" /> : turnOf(item.name) ? <b aria-label={`Reinigung danach, Platz ${turnOf(item.name)}:`}>{turnOf(item.name)}</b> : null}{item.name}</span></button>)}
      {lamps.map(lamp => { const Icon = icons[lamp.icon] ?? Lamp; return <button key={lamp.id} type="button" hidden ref={node => { if (node) markers.current.set(lamp.id, node); else markers.current.delete(lamp.id); }} className={`home3d-lamp${lamp.on ? ' is-on' : ''}${lamp.busy ? ' is-busy' : ''}${lamp.entity && !lamp.known ? ' is-unknown' : ''}${!lamp.entity ? ' is-free' : ''}`} disabled={!setup && (!lamp.switchable || !!pending.length)} aria-label={setup ? `${lamp.label} verbinden` : `${partners(lamp).length > 1 ? lamp.link : lamp.label} ${lamp.on ? 'ausschalten' : lamp.known ? 'einschalten' : 'nicht verfügbar'}`} onClick={() => setup ? setEditing(lamp.id) : toggle(lamp)}><i><Icon aria-hidden="true" /></i></button>; })}
      {devices.map(device => { const Icon = deviceIcons[device.icon] ?? Power; return <button key={device.id} type="button" data-device={device.id} hidden ref={node => { if (node) markers.current.set(`device:${device.id}`, node); else markers.current.delete(`device:${device.id}`); }} className={`home3d-device${device.kind === 'speaker' ? ' is-speaker' : device.kind === 'vacuum' ? ' is-robot' : ''}${device.status.active ? ' is-active' : ''}${device.status.attention ? ' is-done' : ''}${device.status.known ? '' : ' is-unknown'}`} style={{'--progress': `${device.status.progress ?? 0}%`} as CSSProperties} aria-label={`${device.name}: ${device.status.label}`} onClick={() => openDevice(device)}><i><Icon aria-hidden="true" /></i></button>; })}
    </div>

    {phase !== 'ready' && <div className="home3d-cover" role="status">{phase === 'loading' ? <><span className="home3d-spinner" aria-hidden="true" />Wohnung wird geladen …</> : <>{phase === 'lost' ? 'Die 3D-Darstellung wurde vom Gerät angehalten.' : 'Die 3D-Ansicht konnte nicht geladen werden.'}<button type="button" className="home3d-button" onClick={() => { setPhase('loading'); setAttempt(value => value + 1); }}>Neu laden</button></>}</div>}

    <div className="home3d-top">
      <div className="home3d-status">{!focus && !steering && !setup && !zone && <WeatherNow states={states} />}<p><b className={lit ? 'is-lit' : ''} />{goodNight && pending.length ? `Gute Nacht, noch ${pending.length}` : states ? connected.length ? lit === 0 ? 'Alles aus' : lit === 1 ? '1 Lampe an' : `${lit} Lampen an` : 'Noch keine Lampe verbunden' : 'Zustände unbekannt'}</p>
        {!setup && (dousable || goodNight) && <button type="button" className={goodNight ? 'is-busy' : ''} disabled={!!pending.length} aria-label="Gute Nacht: alle Lampen ausschalten" title="Gute Nacht: alle Lampen ausschalten" onClick={() => { setGoodNight(true); switchRoom(null, false); }}><MoonStar aria-hidden="true" /></button>}</div>
      <div className="home3d-tools">
        {(moved || focus || steering) && <button type="button" aria-label="Ansicht zurücksetzen" title="Ansicht zurücksetzen" onClick={() => { if (focus || steering) open(null); else engine.current?.show(null, insets()); }}><Maximize aria-hidden="true" /></button>}
        <button type="button" aria-label={`${moodLabel[mood]}, umschalten`} title={moodLabel[mood]} onClick={() => setMood(nextMood[mood])}><MoodIcon aria-hidden="true" /></button>
        <button type="button" aria-label="Lampen verbinden" title="Lampen verbinden" aria-pressed={setup} onClick={() => { setSetup(value => !value); open(null); }}><Link2 aria-hidden="true" /></button>
        <button type="button" aria-label="3D-Modell verwalten" title="3D-Modell verwalten" onClick={onSettings}><Settings2 aria-hidden="true" /></button>
      </div>
    </div>
    {!focus && !steering && !setup && !zone && !notice && activity.length > 0 && <div className="home3d-activity">
      {activity.filter(device => device.kind !== 'speaker').map(device => { const Icon = deviceIcons[device.icon] ?? Power; return <button key={device.id} type="button" onClick={() => openDevice(device)}><Icon aria-hidden="true" /><span>{device.name}</span><b>{device.status.badge ?? device.status.label}</b></button>; })}
      <span className="home3d-break" aria-hidden="true" />
      {activity.filter(device => device.kind === 'speaker').map(device => <NowPlaying key={device.id} name={device.name} status={device.status} player={player(device)} run={onMedia} onOpen={() => openDevice(device)} />)}
    </div>}
    {notice}

    {zone && robot ? <section ref={panel} className="home3d-panel" aria-label="Bereich reinigen">
      <header><button type="button" className="home3d-icon" aria-label="Zeichnen abbrechen" onClick={endDrawing}><X aria-hidden="true" /></button><div><h2>Bereich reinigen</h2><p>{room?.name ?? 'Ganze Wohnung'}</p></div></header>
      <ZonePanel robot={robot} rect={zone.rect} onStart={() => { if (zone.rect) void robot.cleanZone(zone.rect).then(done => { if (done) { engine.current?.draw(null); setZone(null); setFocus(null); setSteering(false); } }); }} />
    </section> : steering && robot && cleaner ? <section ref={panel} className="home3d-panel" aria-label={cleaner.name} style={sheet === null ? undefined : { '--sheet': `${sheet * 100}%` } as CSSProperties}>
      {bar}<header {...grip}><button type="button" className="home3d-icon" aria-label="Zur Übersicht" onClick={() => open(null)}><ArrowLeft aria-hidden="true" /></button><div><h2>{cleaner.name}</h2><p>{[cleaner.status.label, ...cleaner.status.details].join(' · ')}</p></div>{cleaner.status.known && <LocateButton name={cleaner.name} robot={robot} />}</header>
      <RobotPanel name={cleaner.name} robot={robot} status={cleaner.status} chosen={picked} onChosen={setPicked} map={robotMap} onMap={setRobotMap} onDraw={() => draw(null)} />
    </section> : room || setup ? <section ref={panel} className="home3d-panel" aria-label={setup ? 'Lampen verbinden' : room!.name} style={sheet === null ? undefined : { '--sheet': `${sheet * 100}%` } as CSSProperties}>
      {bar}<header {...grip}>
        <button type="button" className="home3d-icon" aria-label={setup ? 'Fertig' : 'Zur Übersicht'} onClick={() => { setSetup(false); open(null); }}>{setup ? <X aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}</button>
        <div><h2>{setup ? 'Lampen verbinden' : room!.name}</h2>{!setup && <Climate item={info.climate?.find(item => item.room === room!.id)} states={states} />}<p>{setup ? `${connected.length} von ${lamps.length} verbunden, gilt für alle Geräte` : roomSummary(lamps.filter(lamp => lamp.room === room!.id))}</p></div>
        {!setup && <RoomSwitch room={room!} lamps={lamps} busy={!!pending.length} onSwitch={switchRoom} />}
      </header>
      <ul className={setup ? undefined : 'home3d-tiles'}>{setup ? info.rooms.map(item => <li key={item.id} className="home3d-group"><h3>{item.name}</h3><ul>{lamps.filter(lamp => lamp.room === item.id).map(row)}</ul></li>) : <>{roomRows(lamps.filter(lamp => lamp.room === room!.id))}{robot && cleaner && <RoomCleaning key={room!.id} name={cleaner.name} room={room!} robot={robot} status={cleaner.status} onDraw={() => draw(room!.id)} />}{devices.filter(device => device.room === room!.id).map(device => device.kind === 'vacuum' ? null : device.kind === 'speaker' ? <MediaCard key={device.id} name={device.name} status={device.status} player={player(device)} run={onMedia} aim={aim?.id === device.id ? aim : null} elsewhere={sources} /> : device.kind === 'coffee' && coffeeControls(device, states)?.can.mode ? <CoffeeCard key={device.id} name={device.name} status={device.status} controls={coffeeControls(device, states)!} run={onCoffee} aim={aim?.id === device.id ? aim : null} /> : <DeviceRow key={device.id} device={device} aim={aim?.id === device.id ? aim : null} />)}</>}</ul>
    </section> : <div className="home3d-dock" ref={dock} role="group" aria-label="Räume">
      {robot && cleaner && <RobotChip name={cleaner.name} robot={robot} status={cleaner.status} onOpen={steer} />}
      {info.rooms.map(item => <div key={item.id} className={`home3d-chip${lamps.some(lamp => lamp.room === item.id && lamp.on) ? ' is-on' : ''}`}><button type="button" onClick={() => open(item.id)}><strong>{item.name}</strong><small>{roomSummary(lamps.filter(lamp => lamp.room === item.id))}</small></button><RoomSwitch room={item} lamps={lamps} busy={!!pending.length} onSwitch={switchRoom} /></div>)}
    </div>}
    {edited && <AssignDialog key={edited.id} lamp={edited} room={info.rooms.find(item => item.id === edited.room)!} states={states ?? []} anchors={anchors} lamps={lamps} onClose={() => setEditing(null)} onAssign={onAssign} onLink={onLink} />}
  </div>;
}

function WeatherNow({ states }: { states: LampState[] | null }) {
  const state = states?.find(item => item.weather), text = state && weatherText(state.state, state.weather);
  if (!state || !text) return null;
  const Icon = weatherIcons[state.state] ?? Cloud;
  return <p className="home3d-weather" role="img" aria-label={text.details} title={text.details}><Icon aria-hidden="true" /><span>{text.degrees}</span><small>{text.label}</small></p>;
}

function Climate({ item, states }: { item: { temperature?: string; humidity?: string } | undefined; states: LampState[] | null }) {
  if (!item) return null;
  const temperature = numeric(states, item.temperature), humidity = numeric(states, item.humidity);
  return <p className="home3d-climate">{temperature === null && humidity === null ? 'Klima nicht verfügbar' : <>{temperature !== null && <span>{degrees(temperature)}</span>}{humidity !== null && <span><Droplets aria-hidden="true" />{Math.round(humidity)} %<i className="home3d-hidden"> Luftfeuchtigkeit</i></span>}</>}</p>;
}

function DeviceRow({ device: { name, icon, status }, aim }: { device: DeviceView; aim: object | null }) {
  const Icon = deviceIcons[icon] ?? Power, card = useReveal<HTMLLIElement>(aim);
  return <li ref={card} className={`home3d-row home3d-machine${status.active ? ' is-active' : ''}${status.active || status.attention || status.badge ? ' is-wide' : ''}`}>
    <span className={`home3d-icon${status.active ? ' is-active' : status.attention ? ' is-done' : ''}`}><Icon aria-hidden="true" /></span>
    <div><span>{name}</span><small>{[status.label, ...status.details].join(' · ')}</small>{status.progress !== null && <div className="home3d-progress" role="progressbar" aria-label={`${name} Fortschritt`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress)}><i style={{width: `${status.progress}%`}} /></div>}</div>
    {status.badge && <b className="home3d-badge">{status.badge}</b>}
  </li>;
}

function lampLevel(lamp: LampView) { return lamp.on ? Math.max(.08, ((lamp.brightness ?? 255) / 255) ** 1.3) : 0; }
function roomSummary(lamps: LampView[]) {
  const connected = lamps.filter(lamp => lamp.entity), on = connected.filter(lamp => lamp.on).length;
  if (!connected.length) return 'Nicht verbunden';
  if (connected.every(lamp => !lamp.known)) return 'Nicht verfügbar';
  return on ? `${on} von ${connected.length} an` : 'Aus';
}

function RoomSwitch({ room, lamps, busy, onSwitch }: { room: SceneRoom; lamps: LampView[]; busy: boolean; onSwitch: (id: string, on: boolean) => void }) {
  const list = lamps.filter(lamp => lamp.room === room.id && lamp.switchable), on = list.some(lamp => lamp.on);
  return <button type="button" className={`home3d-power${on ? ' is-on' : ''}${lamps.some(lamp => lamp.room === room.id && lamp.busy) ? ' is-busy' : ''}`} disabled={!list.length || busy} aria-label={`${room.name} ${on ? 'ausschalten' : 'einschalten'}`} onClick={() => onSwitch(room.id, !on)}><Power aria-hidden="true" /></button>;
}

function LampRow({ lamp, busy, setup, note, extra, onToggle, onBrightness, onEdit }: { lamp: LampView; note?: string; extra?: ReactNode; busy: boolean; setup: boolean; onToggle: () => void; onBrightness: (value: number) => void; onEdit: () => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const Icon = lamp.known || !lamp.entity ? icons[lamp.icon] ?? Lamp : LightbulbOff;
  const shown = draft ?? percent(lamp.brightness ?? 255);
  const commit = () => { if (draft === null) return; const value = Math.max(1, Math.round(draft / 100 * 255)); setDraft(null); if (value !== lamp.brightness) onBrightness(value); };
  const dimmable = !setup && lamp.on && lamp.canDim && lamp.brightness !== undefined;
  return <li className={`home3d-row${lamp.on ? ' is-on' : ''}`}>
    <button type="button" className={`home3d-icon${lamp.on ? ' is-on' : ''}${lamp.busy ? ' is-busy' : ''}`} disabled={!setup && !!lamp.entity && (!lamp.switchable || busy)} aria-label={setup || !lamp.entity ? `${lamp.label} verbinden` : `${lamp.label} ${lamp.on ? 'ausschalten' : 'einschalten'}`} onClick={setup || !lamp.entity ? onEdit : onToggle}><Icon aria-hidden="true" /></button>
    <div><span>{lamp.label}</span><small>{!lamp.entity ? 'Nicht verbunden' : setup ? lamp.entity : lamp.busy ? 'Wird geschaltet …' : note ? note : lamp.on ? dimmable ? `${shown} %` : 'An' : lamp.known ? 'Aus' : 'Nicht verfügbar'}</small>
      {dimmable && <input type="range" min="1" max="100" value={shown} style={{'--fill': `${shown}%`} as CSSProperties} disabled={busy || !lamp.switchable} aria-label={`${lamp.label} Helligkeit`} aria-valuetext={`${shown} Prozent`} onChange={event => setDraft(Number(event.currentTarget.value))} onPointerUp={commit} onPointerCancel={() => setDraft(null)} onKeyUp={commit} onBlur={commit} />}</div>
    {(setup || !lamp.entity) && <button type="button" className="home3d-button" onClick={onEdit}>{lamp.entity ? 'Ändern' : 'Verbinden'}</button>}
    {extra}
  </li>;
}

function AssignDialog({ lamp, room, states, anchors, lamps, onClose, onAssign, onLink }: { lamp: LampView; room: SceneRoom; states: LampState[]; anchors: DashboardAnchor[]; lamps: LampView[]; onClose: () => void; onAssign: Props['onAssign']; onLink: Props['onLink'] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = anchors.find(item => item.spot === lamp.id);
  const mates = lamps.filter(item => item.entity && item.id !== lamp.id && item.room === lamp.room);
  const linked = lamp.link ? mates.find(item => item.link === lamp.link)?.entity ?? '' : '';
  const [partner, setPartner] = useState(linked);
  const [entity, setEntity] = useState(current?.entity_id ?? ''), [name, setName] = useState(current?.name ?? ''), [saving, setSaving] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  const choices = Array.from(new Set([...states.filter(item => item.controllable).map(item => item.entity_id), ...(current ? [current.entity_id] : [])])).sort();
  const run = async (task: () => Promise<boolean>) => { setSaving(true); setFailed(false); if (await task()) onClose(); else { setFailed(true); setSaving(false); } };
  return <dialog ref={dialog} className="home3d-dialog" aria-label={`${lamp.name} verbinden`} onClose={onClose} onCancel={onClose}>
    <form onSubmit={event => { event.preventDefault(); if (entity) void run(async () => await onAssign(entity, lamp, name.trim() || undefined) && (partner === linked || await onLink(entity, partner || null, `${name.trim() || lamp.name} und ${mates.find(item => item.entity === partner)?.label ?? ''}`))); }}>
      <h2>{lamp.name}</h2><p>{room.name}</p>
      <label>Lampe in Home Assistant<select value={entity} onChange={event => setEntity(event.target.value)}><option value="">Bitte wählen</option>{choices.map(id => { const used = lamps.find(item => item.entity === id && item.id !== lamp.id); return <option key={id} value={id}>{id}{used ? ` (bisher: ${used.label})` : ''}</option>; })}</select></label>
      {!choices.length && <p>Home Assistant meldet gerade keine Lampe, die dein Konto schalten darf.</p>}
      <label>Eigener Name<input value={name} maxLength={60} placeholder={lamp.name} onChange={event => setName(event.target.value)} /></label>
      {mates.length > 0 && <label>Gemeinsam schalten mit<select value={partner} onChange={event => setPartner(event.target.value)}><option value="">Keiner</option>{mates.map(item => <option key={item.id} value={item.entity!}>{item.label}</option>)}</select></label>}
      {failed && <p role="alert">Nicht gespeichert. Bitte erneut versuchen.</p>}
      <footer>{current && <button type="button" className="home3d-button is-quiet" disabled={saving} onClick={() => void run(() => onAssign(current.entity_id, null))}>Trennen</button>}<button type="button" className="home3d-button is-quiet" onClick={onClose}>Abbrechen</button><button type="submit" className="home3d-button is-primary" disabled={!entity || saving}>Speichern</button></footer>
    </form>
  </dialog>;
}
