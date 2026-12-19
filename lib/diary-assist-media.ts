import { maxMealPhotoFileBytes, maxMealPhotoPayloadChars, type MealPhotoCategory } from "./diary-assist-photo.ts";

export function fileBase64(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Die Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
}

export type PhotoCrop = { x: number; y: number; width: number; height: number };
export type PhotoDraft = { id: string; file: File; crop: PhotoCrop; category?: MealPhotoCategory; description?: string };
export const fullPhotoCrop: PhotoCrop = { x: 0, y: 0, width: 1, height: 1 };

async function preparePhoto(file: File, crop: PhotoCrop, maxEncodedLength: number) {
  if (file.size > maxMealPhotoFileBytes) throw new Error("Bitte ein Bild mit höchstens 25 MB wählen.");
  const image = new Image();
  const address = URL.createObjectURL(file);
  try {
    image.src = address;
    await image.decode();
    const left = Math.max(0, Math.round(crop.x * image.naturalWidth));
    const top = Math.max(0, Math.round(crop.y * image.naturalHeight));
    const right = Math.min(image.naturalWidth, Math.round((crop.x + crop.width) * image.naturalWidth));
    const bottom = Math.min(image.naturalHeight, Math.round((crop.y + crop.height) * image.naturalHeight));
    const width = right - left, height = bottom - top;
    if (width <= 0 || height <= 0) throw new Error("Bitte einen größeren Bildausschnitt wählen.");
    const canvas = document.createElement("canvas");
    const paint = canvas.getContext("2d");
    if (!paint) throw new Error("Bildverarbeitung nicht verfügbar.");
    for (const [maxEdge, quality] of [[1500, .85], [1500, .68], [1100, .72], [800, .7]]) {
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      paint.fillStyle = "#fff";
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(image, left, top, width, height, 0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      if (!jpeg.startsWith("data:image/jpeg;base64,")) throw new Error("Das Bild konnte nicht verarbeitet werden.");
      const data = jpeg.slice("data:image/jpeg;base64,".length);
      if (data.length <= maxEncodedLength) return { mimeType: "image/jpeg", data };
    }
    throw new Error("Das Foto ist zu groß. Wähle einen kleineren Ausschnitt.");
  } finally { URL.revokeObjectURL(address); }
}

export async function prepareMealPhotos(photos: PhotoDraft[], signal: AbortSignal) {
  const images = [];
  const budget = Math.floor(maxMealPhotoPayloadChars / photos.length);
  for (const photo of photos) {
    signal.throwIfAborted();
    try {
      images.push({ ...await preparePhoto(photo.file, photo.crop, budget), category: photo.category,
        description: photo.category === "custom" ? photo.description?.trim() : undefined });
    } catch (error) {
      const message = error instanceof Error && !(error instanceof DOMException) ? error.message : "Das Foto konnte nicht geöffnet werden.";
      throw new Error("Foto " + (images.length + 1) + ": " + message);
    }
  }
  return images;
}

export async function prepareVoice(file: Blob) {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await file.arrayBuffer());
    if (decoded.duration > 95) throw new Error("Bitte höchstens 90 Sekunden aufnehmen.");
    const rate = 16000;
    const target = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
    const source = target.createBufferSource();
    source.buffer = decoded;
    source.connect(target.destination);
    source.start();
    const pcm = (await target.startRendering()).getChannelData(0);
    const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    function marker(offset:number, value:string) {
      for (let i=0; i<value.length; i++) wav.setUint8(offset+i,value.charCodeAt(i));
    }
    marker(0,"RIFF"); wav.setUint32(4,36+pcm.length*2,true); marker(8,"WAVE"); marker(12,"fmt ");
    wav.setUint32(16,16,true); wav.setUint16(20,1,true); wav.setUint16(22,1,true);
    wav.setUint32(24,rate,true); wav.setUint32(28,rate*2,true); wav.setUint16(32,2,true); wav.setUint16(34,16,true);
    marker(36,"data"); wav.setUint32(40,pcm.length*2,true);
    for (let i=0; i<pcm.length; i++) {
      const sample = Math.max(-1, Math.min(1, pcm[i]));
      wav.setInt16(44 + i*2,sample * (sample < 0 ? 32768 : 32767),true);
    }
    return fileBase64(new Blob([wav.buffer],{type:"audio/wav"}));
  } finally { await context.close(); }
}
