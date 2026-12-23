"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { readNuzzleTheme, saveNuzzleTheme, type NuzzleTheme } from "@/lib/nuzzle-theme";

const ThemeContext = createContext<{ theme: NuzzleTheme; choose: (theme: NuzzleTheme) => void } | null>(null);

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;
const serverTheme = (): NuzzleTheme => "classic";
const storedTheme = (): NuzzleTheme => {
  try { return readNuzzleTheme(window.localStorage); } catch { return "classic"; }
};

export function NuzzleThemeProvider({ children }: { children: ReactNode }) {
  const savedTheme = useSyncExternalStore(subscribe, storedTheme, serverTheme);
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const [choice, setChoice] = useState<NuzzleTheme | null>(null);
  const theme = choice ?? savedTheme;

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.nuzzleTheme = theme;
    try { saveNuzzleTheme(window.localStorage, theme); } catch { /* The choice still applies for this session. */ }
  }, [theme, ready]);

  return <ThemeContext.Provider value={{ theme, choose: setChoice }}>{children}</ThemeContext.Provider>;
}

export function NuzzleThemeSettings() {
  const value = useContext(ThemeContext);
  if (!value) return null;
  return <div className="settings-card nuzzle-theme-settings">
    <h2>Farbschema</h2>
    <p>Wähle die Farben für dieses Gerät.</p>
    <div className="nuzzle-theme-choices" role="group" aria-label="Farbschema">
      <Button type="button" variant={value.theme === "green" ? "default" : "outline"} aria-pressed={value.theme === "green"} onClick={() => value.choose("green")}>Nuzzle Grün</Button>
      <Button type="button" variant={value.theme === "classic" ? "default" : "outline"} aria-pressed={value.theme === "classic"} onClick={() => value.choose("classic")}>Nest Violett</Button>
      <Button type="button" variant={value.theme === "coral" ? "default" : "outline"} aria-pressed={value.theme === "coral"} onClick={() => value.choose("coral")}>Nuzzle Koralle</Button>
    </div>
  </div>;
}
