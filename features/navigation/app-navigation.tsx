import { BookOpen, ClipboardCheck, HouseHeart, ShoppingBasket, NotebookPen, Coffee as CoffeeIcon, Box } from "lucide-react";
import { MobileNavigation } from "@/components/mobile-navigation";

export type View = "home" | "shopping" | "recipes" | "tasks" | "settings" | "coffee" | "diary" | "dashboard3d";

export function AppNav({
  view,
  setView,
  counts,
}: {
  view: View;
  setView: (view: View) => void;
  counts: Record<"shopping" | "recipes" | "tasks", number>;
}) {
  const badge = (section: "shopping" | "recipes" | "tasks") =>
    counts[section] > 0 ? (
      <span className="nav-badge" aria-label={`${counts[section]} Neuigkeiten`}>
        {counts[section] > 99 ? "99+" : counts[section]}
      </span>
    ) : null;
  return (
    <>
      <aside className="side-rail">
        <button className="brand-mark" onClick={() => setView("home")} aria-label="Nuzzle – zur Startseite">
          <HouseHeart />
        </button>
        <nav aria-label="Hauptnavigation">
          <button
            className={`rail-link ${view === "home" ? "rail-link--active" : ""}`}
            onClick={() => setView("home")}
            type="button"
          >
            <HouseHeart />
            <span>Home</span>
          </button>
          <button
            className={`rail-link ${view === "shopping" ? "rail-link--active" : ""}`}
            onClick={() => setView("shopping")}
            type="button"
          >
            <ShoppingBasket />
            <span>Einkaufen</span>
            {badge("shopping")}
          </button>
          <button
            className={`rail-link ${view === "recipes" ? "rail-link--active" : ""}`}
            onClick={() => setView("recipes")}
            type="button"
          >
            <BookOpen />
            <span>Rezepte</span>
            {badge("recipes")}
          </button>
          <button
            className={`rail-link ${view === "tasks" ? "rail-link--active" : ""}`}
            onClick={() => setView("tasks")}
            type="button"
          >
            <ClipboardCheck />
            <span>Aufgaben</span>
            {badge("tasks")}
          </button>
          <button
            className={`rail-link ${view === "diary" ? "rail-link--active" : ""}`}
            onClick={() => setView("diary")}
            type="button"
          >
            <NotebookPen />
            <span>Tagebuch</span>
          </button>
          <button
            className={`rail-link ${view === "coffee" ? "rail-link--active" : ""}`}
            onClick={() => setView("coffee")}
            type="button"
          >
            <CoffeeIcon />
            <span>Kaffee</span>
          </button>
          <button className={`rail-link ${view === "dashboard3d" ? "rail-link--active" : ""}`} onClick={() => setView("dashboard3d")} type="button"><Box /><span>3D Zuhause</span></button>
        </nav>
      </aside>
      <MobileNavigation active={view}>
        <button
          className={view === "home" ? "active" : ""}
          aria-current={view === "home" ? "page" : undefined}
          onClick={() => setView("home")}
          type="button"
        >
          <HouseHeart />
          <span>Home</span>
        </button>
        <button
          className={view === "shopping" ? "active" : ""}
          aria-current={view === "shopping" ? "page" : undefined}
          onClick={() => setView("shopping")}
          type="button"
        >
          <ShoppingBasket />
          <span>Einkaufen</span>
          {badge("shopping")}
        </button>
        <button
          className={view === "recipes" ? "active" : ""}
          aria-current={view === "recipes" ? "page" : undefined}
          onClick={() => setView("recipes")}
          type="button"
        >
          <BookOpen />
          <span>Rezepte</span>
          {badge("recipes")}
        </button>
        <button
          className={view === "tasks" ? "active" : ""}
          aria-current={view === "tasks" ? "page" : undefined}
          onClick={() => setView("tasks")}
          type="button"
        >
          <ClipboardCheck />
          <span>Aufgaben</span>
          {badge("tasks")}
        </button>
        <button
          className={view === "diary" ? "active" : ""}
          aria-current={view === "diary" ? "page" : undefined}
          onClick={() => setView("diary")}
          type="button"
        >
          <NotebookPen />
          <span>Tagebuch</span>
        </button>
        <button
          className={view === "coffee" ? "active" : ""}
          aria-current={view === "coffee" ? "page" : undefined}
          onClick={() => setView("coffee")}
          type="button"
        >
          <CoffeeIcon />
          <span>Kaffee</span>
        </button>
        <button className={view === "dashboard3d" ? "active" : ""} aria-current={view === "dashboard3d" ? "page" : undefined} onClick={() => setView("dashboard3d")} type="button"><Box /><span>3D Zuhause</span></button>
      </MobileNavigation>
    </>
  );
}
