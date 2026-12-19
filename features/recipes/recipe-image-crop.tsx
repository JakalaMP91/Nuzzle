import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

export function RecipeImageCrop({
  source,
  onCancel,
  onApply,
}: {
  source: string;
  onCancel: () => void;
  onApply: (image: string) => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });
  const viewport = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number; position: { x: number; y: number } } | null>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => setSize({ width: image.naturalWidth, height: image.naturalHeight });
    image.src = source;
  }, [source]);
  const cropWidth = size.width && size.height ? Math.min(size.width, size.height * 0.75) / zoom : 0;
  const cropHeight = cropWidth / 0.75;
  const imageWidth = cropWidth ? size.width / cropWidth : 1;
  const imageHeight = cropHeight ? size.height / cropHeight : 1;
  function applyCrop() {
    if (!size.width || !size.height) return;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 800;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(
        image,
        (size.width - cropWidth) * position.x,
        (size.height - cropHeight) * position.y,
        cropWidth,
        cropHeight,
        0,
        0,
        600,
        800,
      );
      onApply(canvas.toDataURL("image/jpeg", 0.84));
    };
    image.src = source;
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent className="recipe-crop-dialog">
        <DialogHeader>
          <DialogTitle>Rezeptfoto zuschneiden</DialogTitle>
          <DialogDescription>Bild verschieben oder vergrößern, bis der Ausschnitt passt.</DialogDescription>
        </DialogHeader>
        <div
          ref={viewport}
          className="recipe-crop-viewport"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, position };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || current.pointerId !== event.pointerId || !viewport.current) return;
            const width = viewport.current.clientWidth;
            const height = viewport.current.clientHeight;
            setPosition({
              x:
                imageWidth > 1
                  ? Math.max(
                      0,
                      Math.min(1, current.position.x - (event.clientX - current.x) / ((imageWidth - 1) * width)),
                    )
                  : 0.5,
              y:
                imageHeight > 1
                  ? Math.max(
                      0,
                      Math.min(1, current.position.y - (event.clientY - current.y) / ((imageHeight - 1) * height)),
                    )
                  : 0.5,
            });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <img
            src={source}
            alt="Bildausschnitt"
            draggable={false}
            style={{
              width: `${imageWidth * 100}%`,
              height: `${imageHeight * 100}%`,
              left: `${(1 - imageWidth) * position.x * 100}%`,
              top: `${(1 - imageHeight) * position.y * 100}%`,
            }}
          />
        </div>
        <div className="recipe-crop-zoom">
          <Label htmlFor="recipe-crop-zoom">Vergrößern</Label>
          <input
            id="recipe-crop-zoom"
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Abbrechen
          </Button>
          <Button type="button" onClick={applyCrop} disabled={!size.width}>
            Ausschnitt übernehmen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
