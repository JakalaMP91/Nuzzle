"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Crop, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fullPhotoCrop, type PhotoCrop, type PhotoDraft } from "@/lib/diary-assist-media";
import { maxMealPhotoDescription, mealPhotoCategories, type MealPhotoCategory } from "@/lib/diary-assist-photo";

type Point = { x: number; y: number };
const minSize = 0.05;
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function DiaryPhotoCrop({ photo, position, onEdit, onDiscard }: {
  photo: PhotoDraft;
  position: number;
  onEdit: (patch: Partial<Pick<PhotoDraft, "crop" | "category" | "description">>) => void;
  onDiscard: () => void;
}) {
  const { file, crop } = photo;
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState(false);
  const setCrop = (crop: PhotoCrop) => onEdit({ crop });
  const origin = useRef<Point | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setPreview(url);
    image.onerror = () => setFailed(true);
    image.src = url;
    return () => { image.onload = image.onerror = null; URL.revokeObjectURL(url); };
  }, [file]);

  function point(event: PointerEvent<HTMLDivElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: limit((event.clientX - bounds.left) / bounds.width, 0, 1), y: limit((event.clientY - bounds.top) / bounds.height, 0, 1) };
  }
  function draw(event: PointerEvent<HTMLDivElement>) {
    if (!origin.current) return;
    const start = origin.current;
    const end = point(event);
    const width = Math.abs(start.x - end.x), height = Math.abs(start.y - end.y);
    if (width >= minSize && height >= minSize) setCrop({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width, height });
  }
  const margins = [
    { label: "Links", value: crop.x, max: crop.x + crop.width - minSize, set: (value: number) => ({ ...crop, x: value, width: crop.width + crop.x - value }) },
    { label: "Rechts", value: 1 - crop.x - crop.width, max: 1 - crop.x - minSize, set: (value: number) => ({ ...crop, width: 1 - crop.x - value }) },
    { label: "Oben", value: crop.y, max: crop.y + crop.height - minSize, set: (value: number) => ({ ...crop, y: value, height: crop.height + crop.y - value }) },
    { label: "Unten", value: 1 - crop.y - crop.height, max: 1 - crop.y - minSize, set: (value: number) => ({ ...crop, height: 1 - crop.y - value }) },
  ];
  return <section className="diary-photo-crop" aria-label={"Foto " + position + " bearbeiten"}>
    <h3><Crop />Foto {position} zuschneiden</h3>
    {failed && <p role="alert">Das Bild konnte nicht geöffnet werden. Bitte ein anderes Foto wählen.</p>}
    {!failed && !preview && <p role="status">Foto wird geladen …</p>}
    {preview && <><p>Ziehe einen Rahmen um die Mahlzeit.</p>
      <div className="diary-photo-preview" onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        origin.current = point(event);
        event.currentTarget.setPointerCapture(event.pointerId);
      }} onPointerMove={draw} onPointerUp={event => { draw(event); origin.current = null; }} onPointerCancel={() => { origin.current = null; }}
        onLostPointerCapture={() => { origin.current = null; }}>
        {/* The photo is this device's temporary object URL. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="Vorschau der Mahlzeit" draggable={false} />
        <span aria-hidden="true" className="diary-photo-frame" style={{ left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.width * 100 + "%", height: crop.height * 100 + "%" }} />
      </div>
      <details><summary>Ränder einstellen</summary><div className="diary-pair">
        {margins.map(margin => <label key={margin.label}>{margin.label}<input type="range" min="0" max={Math.max(0, Math.floor(margin.max * 100))}
          value={Math.round(margin.value * 100)} onChange={event => setCrop(margin.set(Number(event.target.value) / 100))} /></label>)}
      </div></details>
      <label>Kategorie für Foto {position} (optional)<select value={photo.category ?? ""}
        onChange={event => onEdit({ category: (event.target.value || undefined) as MealPhotoCategory | undefined })}>
        <option value="">Keine Kategorie</option>
        {Object.entries(mealPhotoCategories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      {photo.category === "custom" && <label>Freitext für Foto {position} (optional)<textarea rows={2}
        maxLength={maxMealPhotoDescription} value={photo.description ?? ""} onChange={event => onEdit({ description: event.target.value })} /></label>}
    </>}
    <div className="diary-actions">
      {preview && <Button type="button" variant="outline" onClick={() => setCrop(fullPhotoCrop)}>Ganzes Foto</Button>}
      <Button type="button" variant="ghost" onClick={onDiscard}><Trash2 />Foto entfernen</Button>
    </div>
  </section>;
}
