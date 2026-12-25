"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Camera, Images, Mic, Plus, RefreshCw, Sparkles, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { askDiaryAssist, type useDiaryOperation } from "./diary-assist";
import { DiaryIngredientSheet, ingredientLabels } from "./diary-ingredient-sheet";
import { fullPhotoCrop, prepareMealPhotos, prepareVoice, type PhotoDraft } from "@/lib/diary-assist-media";
import { maxMealPhotoDescription, maxMealPhotoFileBytes, maxMealPhotos } from "@/lib/diary-assist-photo";
import { DiaryPhotoCrop } from "./diary-photo-crop";
import { diaryIngredientQuantity, diaryIngredientText, ingredientsForNutrition, nutritionEstimate } from "@/lib/diary-ingredient";
import { isPortionMultiplier, mealPortionFactor, mealPortionLabel, portionFractions, portionIngredientQuantity, portionNutrition, scaleMealAmount, type PortionFraction } from "@/lib/diary-portion";
import { parsePositiveAmount } from "@/lib/recipe-quantity";
import type { Nutrition, Proposal } from "@/lib/diary-assist";
import { fromRecipe, type DiaryRecipe, type Ingredient } from "@/lib/diary-display";
import type { Entry } from "@/lib/diary-model";
import { applyMealTemplate, type MealFavorite } from "@/lib/diary-meal-favorites";

type Capture = { source: "Foto"; photos: PhotoDraft[]; text: string } | { source: "Sprache"; audio: Blob } | { source: "Beschreibung" | "Link"; text: string };
type Recording = { recorder: MediaRecorder; stream: MediaStream; timer: number; analyze: boolean };
type Props = {
  entry: Entry;
  recipes: DiaryRecipe[];
  favorites: MealFavorite[];
  onRemoveFavorite: (id: string) => void;
  readOnly: boolean;
  isDeviation: boolean;
  operation: ReturnType<typeof useDiaryOperation>;
  onRecordingChange: (active: boolean) => void;
  onPortionValidityChange: (valid: boolean) => void;
  onChange: (update: (entry: Entry) => Entry) => void;
};
const nutritionLabels = { energyKcal: "Energie (kcal)", proteinG: "Eiweiß (g)", fatG: "Fett (g)", carbsG: "Kohlenhydrate (g)" } as const;
const ingredientsOf = (entry: Entry): Ingredient[] => Array.isArray(entry.data.ingredients) ? entry.data.ingredients : [];
const ingredientKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
const parseCustomMultiplier = (raw: string) => parsePositiveAmount(raw.trim().replace(/^([.,])/, "0$1"));
const formatMultiplier = (value: unknown) => isPortionMultiplier(value)
  ? value.toLocaleString("de-DE", { maximumSignificantDigits: 16, useGrouping: false }) : "";

export function DiaryMealFields({ entry, recipes, favorites, onRemoveFavorite, readOnly, isDeviation, operation, onRecordingChange, onPortionValidityChange, onChange }: Props) {
  const [menu, setMenu] = useState<"photo" | "recipe" | null>(null);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [photoDescription, setPhotoDescription] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState("");
  const [link, setLink] = useState("");
  const [mic, setMic] = useState<"idle" | "waiting" | "recording">("idle");
  const [retry, setRetry] = useState<Extract<Capture, { source: "Sprache" }> | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [feedback, setFeedback] = useState("");
  const [ingredientSheet, setIngredientSheet] = useState<number | "new" | null>(null);
  const [nutritionRequest, setNutritionRequest] = useState(false);
  const [customPortion, setCustomPortion] = useState(() => isPortionMultiplier(entry.data.portionMultiplier));
  const [customMultiplier, setCustomMultiplier] = useState(() => formatMultiplier(entry.data.portionMultiplier));
  const invalidMultiplier = customPortion && parseCustomMultiplier(customMultiplier) === null;
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const nutritionDetails = useRef<HTMLDetailsElement>(null);
  const recording = useRef<Recording | null>(null);
  const turn = useRef(0);
  const ingredients = ingredientsOf(entry);
  const nutrition = entry.data.nutrition as Proposal["nutrition"];
  const portionFactor = mealPortionFactor(entry.data);
  const portionLabel = mealPortionLabel(entry.data);
  const nutritionIngredients = ingredientsForNutrition(ingredients);
  const hasNutrition = Object.keys(nutritionLabels).some(key => nutritionEstimate(nutrition?.[key as keyof typeof nutritionLabels]) !== undefined);
  const nutritionRows = Object.entries(nutritionLabels).flatMap(([key, label]) => {
    const value = portionNutrition(nutrition?.[key as keyof typeof nutritionLabels], portionFactor, key === "energyKcal");
    return value === undefined ? [] : [{ key, label, value }];
  });
  const editedIngredient = typeof ingredientSheet === "number" ? ingredients[ingredientSheet] : undefined;
  const editedQuantity = editedIngredient && portionIngredientQuantity(editedIngredient, portionFactor);
  const inputBusy = operation.busy || mic !== "idle";
  const canRefreshNutrition = nutritionIngredients.length > 0 && (!hasNutrition || nutrition?.stale);
  const activePhoto = photos.find(item => item.id === selectedPhoto) ?? photos[0];
  const photoPosition = activePhoto ? photos.indexOf(activePhoto) + 1 : 0;

  useEffect(() => () => {
    turn.current++;
    const active = recording.current;
    if (!active) return;
    window.clearTimeout(active.timer);
    if (active.recorder.state !== "inactive") active.recorder.stop();
    active.stream.getTracks().forEach(track => track.stop());
  }, []);

  function apply(proposal: Proposal) {
    setProposals([]);
    if (proposal.source === "Beschreibung") {
      const known = new Set(ingredients.map(i => ingredientKey(i.name)));
      const additions = proposal.ingredients.filter(i => {
        const key = ingredientKey(i.name);
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
      setFeedback(additions.length
        ? additions.length === 1 ? "Eine Zutat vorgeschlagen." : additions.length + " Zutaten vorgeschlagen."
        : "Keine weiteren Zutaten gefunden.");
      if (!additions.length) return;
      onChange(current => ({ ...current, data: { ...current.data, ingredients: [...ingredientsOf(current), ...additions],
        source: current.data.source || proposal.source,
        nutrition: ingredients.length ? (nutrition && { ...nutrition, stale: true }) : proposal.nutrition } }));
      return;
    }
    onChange(current => ({ ...current, title: proposal.title, data: { ...current.data, recipeId: undefined,
      source: proposal.source, ingredients: proposal.ingredients, nutrition: proposal.nutrition } }));
    setFeedback("Vorschlag übernommen. Prüfe die Zutaten.");
  }

  function analyze(input: Capture) {
    setNutritionRequest(false);
    setMenu(input.source === "Foto" ? "photo" : null);
    setFeedback("");
    setProposals([]);
    setRetry(input.source === "Sprache" ? input : null);
    void operation.run(async signal => {
      const payload = { mode: "capture", structured: true, source: input.source, text: "text" in input ? input.text : "",
        ...("photos" in input && { images: await prepareMealPhotos(input.photos, signal) }),
        ...("audio" in input && { audio: await prepareVoice(input.audio) }) };
      if (signal.aborted) return;
      const result = await askDiaryAssist<{ dishes: Omit<Proposal, "source">[] }>(payload, signal);
      if (signal.aborted) return;
      const source = input.source === "Link" ? "Link: " + input.text : input.source;
      const dishes = result.dishes.map(dish => ({ ...dish, source }));
      setRetry(null);
      if (input.source === "Foto") { setPhotos([]); setPhotoDescription(""); setMenu(null); }
      if (dishes.length === 1) apply(dishes[0]);
      else if (input.source === "Beschreibung" || input.source === "Sprache" || (input.source === "Foto" && input.photos.length > 1)) {
        const proposed = dishes.flatMap(dish => dish.ingredients);
        apply({
          title: [...new Set(dishes.map(dish => dish.title))].join(", ").slice(0, 160).trim(),
          source,
          ingredients: input.source === "Foto"
            ? [...new Map(proposed.map(item => [ingredientKey(item.name), item])).values()]
            : proposed,
        });
      }
      else setProposals(dishes);
    });
  }

  function stopRecording(analyzeAudio: boolean) {
    const active = recording.current;
    if (active?.recorder.state === "recording") {
      active.analyze = analyzeAudio;
      active.recorder.stop();
    } else if (mic === "waiting") {
      turn.current++;
      setMic("idle");
      onRecordingChange(false);
    }
  }

  async function startRecording() {
    const currentTurn = ++turn.current;
    setMenu(null);
    setMic("waiting");
    onRecordingChange(true);
    setNutritionRequest(false);
    operation.setError("");
    setFeedback("");
    setRetry(null);
    setProposals([]);
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== "function" ||
          typeof AudioContext !== "function" || typeof OfflineAudioContext !== "function") {
        throw new Error("Dieses Gerät unterstützt die Aufnahme nicht. Du kannst die Beschreibung eingeben.");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (currentTurn !== turn.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const active: Recording = { recorder, stream, timer: 0, analyze: false };
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        window.clearTimeout(active.timer);
        active.stream.getTracks().forEach(track => track.stop());
        if (recording.current === active) recording.current = null;
        if (currentTurn !== turn.current) return;
        setMic("idle");
        onRecordingChange(false);
        const audio = new Blob(chunks, { type: recorder.mimeType });
        if (active.analyze && audio.size) analyze({ source: "Sprache", audio });
        else if (active.analyze) operation.setError("Die Aufnahme ist leer. Bitte erneut versuchen.");
        else if (audio.size && active.timer === 0) setRetry({ source: "Sprache", audio });
      };
      recorder.start();
      recording.current = active;
      active.timer = window.setTimeout(() => {
        active.timer = 0;
        if (recorder.state === "recording") recorder.stop();
      }, 90000);
      setMic("recording");
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      if (currentTurn !== turn.current) return;
      setMic("idle");
      onRecordingChange(false);
      operation.setError(error instanceof DOMException
        ? "Kein Zugriff auf das Mikrofon. Bitte die Berechtigung prüfen oder Text eingeben."
        : error instanceof Error ? error.message : "Aufnahme nicht möglich.");
    }
  }

  function chooseRecipe(id: string) {
    const recipe = recipes.find(candidate => candidate.id === id);
    if (!recipe) return;
    const snapshot = fromRecipe(recipe);
    onChange(current => ({ ...current, title: snapshot.title, data: { ...current.data, ...snapshot.data, nutrition: undefined } }));
    setMenu(null);
    setProposals([]);
    setRetry(null);
    setFeedback("Rezept übernommen.");
  }

  function chooseFavorite(favorite: MealFavorite) {
    onChange(current => applyMealTemplate(current, favorite));
    setCustomPortion(isPortionMultiplier(favorite.data.portionMultiplier));
    setCustomMultiplier(formatMultiplier(favorite.data.portionMultiplier));
    onPortionValidityChange(true);
    setMenu(null);
    setProposals([]);
    setRetry(null);
    setNutritionRequest(false);
    operation.setError("");
    setFeedback("");
  }

  function addPhotos(files: File[]) {
    if (!files.length) return;
    const valid = files.filter(file => file.size <= maxMealPhotoFileBytes);
    const slots = maxMealPhotos - photos.length;
    const added = valid.slice(0, slots).map(file => ({ id: crypto.randomUUID(), file, crop: fullPhotoCrop }));
    setNutritionRequest(false);
    operation.setError([
      valid.length < files.length ? "Fotos über 25 MB wurden ausgelassen." : "",
      valid.length > slots ? "Pro Mahlzeit sind bis zu " + maxMealPhotos + " Fotos möglich." : "",
    ].filter(Boolean).join(" "));
    setMenu("photo");
    setRetry(null);
    setFeedback("");
    setProposals([]);
    if (!added.length) return;
    setPhotos(current => [...current, ...added]);
    setSelectedPhoto(added[0].id);
  }

  function updateIngredients(items: Ingredient[]) {
    const next = ingredientsForNutrition(items);
    const changed = JSON.stringify(next) !== JSON.stringify(nutritionIngredients);
    onChange(current => ({ ...current, data: { ...current.data, ingredients: items,
      ...(nutrition && changed && { nutrition: next.length ? { ...nutrition, stale: true } : undefined }) } }));
    setIngredientSheet(null);
  }

  function refreshNutrition() {
    if (!canRefreshNutrition || inputBusy) return;
    setNutritionRequest(true);
    if (nutritionDetails.current) nutritionDetails.current.open = true;
    void operation.run(async signal => {
      const result = await askDiaryAssist<{ nutrition: Nutrition }>({ mode: "nutrition", ingredients: nutritionIngredients }, signal);
      if (signal.aborted) return;
      onChange(current => ({ ...current, data: { ...current.data, nutrition: result.nutrition } }));
    });
  }

  function choosePortion(portionFraction?: PortionFraction) {
    setCustomPortion(false);
    setCustomMultiplier("");
    onPortionValidityChange(true);
    onChange(current => ({ ...current, data: { ...current.data, portion: undefined, portionFraction, portionMultiplier: undefined } }));
  }

  function saveIngredient(item: Ingredient) {
    const storedAmount = editedIngredient && item.amount === editedQuantity?.amount
      ? diaryIngredientQuantity(editedIngredient).amount
      : scaleMealAmount(item.amount, 1 / portionFactor);
    const ingredient = { ...item, amount: storedAmount };
    updateIngredients(ingredientSheet === "new" ? [...ingredients, ingredient]
      : ingredients.map((current, index) => index === ingredientSheet ? ingredient : current));
  }

  return <>
    {!readOnly && <>
      <div className="diary-meal-tools" aria-label="Mahlzeit übernehmen" role="group">
        <Button type="button" variant="outline" aria-expanded={menu === "photo"} disabled={inputBusy} onClick={() => setMenu(menu === "photo" ? null : "photo")}><Camera />Foto{photos.length > 0 && " (" + photos.length + ")"}</Button>
        <Button type="button" variant="outline" aria-label="Sprachaufnahme" aria-pressed={mic === "recording"} disabled={operation.busy || mic === "waiting"}
          onClick={() => mic === "recording" ? stopRecording(true) : void startRecording()}>{mic === "recording" ? <Square /> : <Mic />}Sprache</Button>
        <Button type="button" variant="outline" aria-expanded={menu === "recipe"} disabled={inputBusy} onClick={() => setMenu(menu === "recipe" ? null : "recipe")}><BookOpen />Rezept</Button>
      </div>
      {favorites.length > 0 && <details>
        <summary>Favoriten <small>({favorites.length})</small></summary>
        <ul className="diary-meal-favorites" aria-label="Mahlzeitenfavoriten">
          {favorites.map(favorite => <li key={favorite.id}>
            <Button type="button" variant="outline" disabled={inputBusy} onClick={event => {
              event.currentTarget.closest("details")?.removeAttribute("open");
              chooseFavorite(favorite);
            }}><span>{favorite.title}</span>{mealPortionLabel(favorite.data) && <small>{mealPortionLabel(favorite.data)}</small>}</Button>
            <Button type="button" variant="ghost" size="icon" disabled={inputBusy}
              aria-label={favorite.title + " aus Favoriten entfernen"} title="Aus Favoriten entfernen"
              onClick={() => onRemoveFavorite(favorite.id)}><X /></Button>
          </li>)}
        </ul>
      </details>}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        addPhotos(files);
      }} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        addPhotos(files);
      }} />
      {menu === "photo" && !inputBusy && <section className="diary-meal-source diary-meal-photos" aria-label="Mahlzeitenfotos">
        <small>{photos.length} von {maxMealPhotos} Fotos</small>
        <div className="diary-pair">
          <Button type="button" variant="outline" disabled={photos.length >= maxMealPhotos} onClick={() => camera.current?.click()}><Camera />Kamera</Button>
          <Button type="button" variant="outline" disabled={photos.length >= maxMealPhotos} onClick={() => gallery.current?.click()}><Images />Galerie</Button>
        </div>
        {photos.length > 1 && <div className="diary-chips" role="group" aria-label="Foto auswählen">
          {photos.map((item, index) => <button key={item.id} type="button" aria-pressed={item.id === activePhoto?.id}
            onClick={() => setSelectedPhoto(item.id)}>Foto {index + 1}</button>)}
        </div>}
        {activePhoto && <>
          <DiaryPhotoCrop key={activePhoto.id} photo={activePhoto} position={photoPosition}
            onEdit={patch => setPhotos(current => current.map(item => item.id === activePhoto.id ? { ...item, ...patch } : item))}
            onDiscard={() => setPhotos(current => current.filter(item => item.id !== activePhoto.id))} />
          <label>Beschreibung für alle Fotos (optional)<textarea rows={2} maxLength={maxMealPhotoDescription}
            value={photoDescription} onChange={event => setPhotoDescription(event.target.value)} /></label>
          <small>Beim Auswerten gehen die gewählten Ausschnitte und deine Angaben an das KI-Modell aus deinen Einstellungen.</small>
          <Button type="button" onClick={() => analyze({ source: "Foto", photos, text: photoDescription.trim() })}><Sparkles />{photos.length === 1 ? "Foto auswerten" : "Fotos gemeinsam auswerten"}</Button>
        </>}
      </section>}
      {menu === "recipe" && <div className="diary-meal-source">
        {recipes.length ? <label>Rezept aus dem Kochbuch<select value="" onChange={event => chooseRecipe(event.target.value)}>
          <option value="" disabled>Rezept auswählen</option>
          {[...recipes].sort((a, b) => a.title.localeCompare(b.title, "de")).map(recipe => <option value={recipe.id} key={recipe.id}>{recipe.title}</option>)}
        </select></label> : <small>Im Kochbuch sind noch keine Rezepte gespeichert.</small>}
        <details><summary>Öffentlichen Rezeptlink verwenden</summary>
          <label>Rezeptlink<input type="text" inputMode="url" maxLength={2048} value={link} placeholder="https://" onChange={event => setLink(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); if (link.trim()) analyze({ source: "Link", text: link.trim() }); } }} /></label>
          <Button type="button" variant="outline" disabled={!link.trim()} onClick={() => analyze({ source: "Link", text: link.trim() })}>Mit Gemini auswerten</Button>
        </details>
      </div>}
      {mic !== "idle" && <div className="diary-meal-source">
        <small role="status">{mic === "waiting" ? "Warte auf Mikrofonzugriff …" : "Aufnahme läuft. Beim Auswerten wird sie an die KI aus deinen Einstellungen gesendet."}</small>
        <div className="diary-actions">
          {mic === "recording" && <Button type="button" onClick={() => stopRecording(true)}><Square />Stoppen und auswerten</Button>}
          <Button type="button" variant="outline" onClick={() => stopRecording(false)}>Verwerfen</Button>
        </div>
      </div>}
      {operation.busy && !nutritionRequest && <div className="diary-actions"><small role="status">KI wertet aus …</small>
        <Button type="button" variant="outline" onClick={operation.cancel}>Abbrechen</Button>
      </div>}
      {operation.error && !nutritionRequest && <p className="diary-meal-error" role="alert">{operation.error}</p>}
      {retry && !inputBusy && <Button type="button" variant="outline" onClick={() => analyze(retry)}>
        Aufnahme auswerten
      </Button>}
      {proposals.length > 1 && <label>Gericht auswählen<select value="" disabled={inputBusy} onChange={event => {
        const selected = proposals[Number(event.target.value)];
        if (selected) apply(selected);
      }}><option value="" disabled>Vorschläge auswählen</option>
        {proposals.map((proposal, index) => <option key={index} value={index}>{proposal.title}</option>)}
      </select></label>}
    </>}
    <div className="diary-meal-description">
      <label>Beschreibung<input required maxLength={180} placeholder="z. B. Pasta mit Tomaten und Basilikum" value={entry.title} disabled={inputBusy}
        onChange={event => {
          const title = event.target.value;
          onChange(current => ({ ...current, title }));
        }} /></label>
      {!readOnly && <Button type="button" variant="outline" aria-label="Zutaten aus der Beschreibung mit KI vorschlagen" disabled={inputBusy || !entry.title.trim()}
        onClick={() => analyze({ source: "Beschreibung", text: entry.title.trim() })}><Sparkles />KI</Button>}
    </div>
    {portionLabel && <small className="diary-portion-note">Portionsnotiz · {portionLabel}</small>}
    {!readOnly && feedback && <small role="status">{feedback}</small>}
    <section className="diary-meal-ingredients" aria-label="Zutaten">
      <div className="diary-ingredients-heading"><h2>Zutaten</h2>{!readOnly && <Button type="button" variant="outline" disabled={inputBusy} onClick={() => setIngredientSheet("new")}><Plus />Hinzufügen</Button>}</div>
      {!!ingredients.length && <ul>{ingredients.map((item, index) => {
        const detail = [diaryIngredientText(item, portionIngredientQuantity(item, portionFactor)),
          item.status === "confirmed" ? "" : ingredientLabels[item.status]].filter(Boolean).join(" · ");
        const label = <><strong>{item.name}</strong>{detail && <small>{detail}</small>}</>;
        return <li key={index} data-status={item.status}>{readOnly ? <span>{label}</span> : <button type="button" disabled={inputBusy}
          aria-label={`${item.name} bearbeiten`} onClick={() => setIngredientSheet(index)}>{label}</button>}</li>;
      })}</ul>}
    </section>
    {!readOnly && <div className="diary-portion-options">
      <strong>Portion</strong>
      <div className="diary-chips" role="group" aria-label="Portion">
        <button type="button" disabled={inputBusy} aria-pressed={!customPortion && !portionLabel} onClick={() => choosePortion()}>Ganz</button>
        {portionFractions.map(fraction => <button key={fraction} type="button" disabled={inputBusy}
          aria-pressed={!customPortion && entry.data.portionFraction === fraction} onClick={() => choosePortion(fraction)}>{fraction}</button>)}
        <button type="button" disabled={inputBusy} aria-pressed={customPortion} onClick={() => {
          setCustomPortion(true);
          onPortionValidityChange(parseCustomMultiplier(customMultiplier) !== null);
        }}>Eigener Faktor</button>
      </div>
      {customPortion && <label>Eigener Multiplikator<input name="portionMultiplier" type="text" inputMode="decimal" required maxLength={24}
        aria-invalid={invalidMultiplier && !!customMultiplier} placeholder="z. B. 1,5" value={customMultiplier} onChange={event => {
          const raw = event.target.value;
          const value = parseCustomMultiplier(raw);
          setCustomMultiplier(raw);
          onPortionValidityChange(value !== null);
          if (value !== null) onChange(current => ({ ...current, data: {
            ...current.data, portion: undefined, portionFraction: undefined, portionMultiplier: value,
          } }));
        }} />{invalidMultiplier && customMultiplier && <small>Gib einen Multiplikator größer als null ein.</small>}</label>}
    </div>}
    {(isDeviation || Boolean(entry.data.deviation)) && <label>Abweichungen (optional)<input value={String(entry.data.deviation ?? "")} onChange={event => {
      const deviation = event.target.value;
      onChange(current => ({ ...current, data: { ...current.data, deviation } }));
    }} /></label>}
    {(!readOnly || nutritionRows.length > 0) && <div className="diary-nutrition">
      <details ref={nutritionDetails}><summary>Nährwerte{nutritionRows.length > 0 && (nutrition?.stale ? " · veraltet" : " · geschätzt")}</summary>
        {nutrition?.stale && <p>Die Schätzung ist nach der Änderung veraltet.</p>}
        {!nutritionRows.length && <p>{nutritionIngredients.length ? "Noch keine Schätzung verfügbar." : "Füge Zutaten für eine Schätzung hinzu."}</p>}
        {nutritionRows.map(({ key, label, value }) => <p key={key}>{label} · ca. {value.toLocaleString("de-DE")}</p>)}
        {nutritionRequest && operation.busy && <div className="diary-actions"><small role="status">Nährwerte werden geschätzt …</small>
          <Button type="button" variant="outline" onClick={operation.cancel}>Abbrechen</Button>
        </div>}
        {nutritionRequest && operation.error && <p className="diary-meal-error" role="alert">{operation.error}</p>}
      </details>
      {!readOnly && <Button className="diary-nutrition-refresh" type="button" size="icon" variant="ghost"
        aria-label="Nährwerte aktualisieren" title="Nährwerte mit KI aktualisieren"
        disabled={!canRefreshNutrition || inputBusy} onClick={refreshNutrition}><RefreshCw /></Button>}
    </div>}
    {!readOnly && ingredientSheet !== null && <DiaryIngredientSheet
      ingredient={editedIngredient}
      initialQuantity={editedQuantity}
      portion={portionFactor !== 1}
      onClose={() => setIngredientSheet(null)}
      onSave={saveIngredient}
      onRemove={() => updateIngredients(ingredients.filter((_, i) => i !== ingredientSheet))} />}
  </>;
}
