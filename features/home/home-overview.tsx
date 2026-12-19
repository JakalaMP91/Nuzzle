import {
  BookOpen, Check, ChevronRight, ClipboardCheck, Coffee, NotebookPen, Plus, Settings, ShoppingBasket,
} from "lucide-react";
import { HouseholdActivity } from "@/components/household-activity";
import { berlinNow } from "@/lib/diary-display";
import { describeNotices, noticePreviews, type NoticeState, type PreviewKind } from "@/lib/household-notices";
import { taskDueAt } from "@/lib/task-reminders";
import type { CommentAuthor } from "@/lib/household-identity";
import { taskPerson, type HouseholdTask } from "@/features/tasks/model";
import type { View } from "@/features/navigation/app-navigation";

const berlinDay = new Intl.DateTimeFormat("de-DE", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin",
});
const shortDay = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "Europe/Berlin" });

function HomeNotice({ state, kind, prefix, label }: {
  state: NoticeState; kind: PreviewKind; prefix: string; label: string;
}) {
  const section = kind === "new-item" || kind === "purchased" ? state.shopping : state.tasks;
  const count = section.filter((key) => key.startsWith(`${prefix}:`)).length;
  if (!count) return null;
  const names = noticePreviews(state, kind).map((entry) => entry.label).join(" · ");
  return <span className="home-tile-notice" title={names}>{label} {count}{names && ` · ${names}`}</span>;
}

export function HomeOverview({
  itemCount, recipeCount, coffeeCount, tasks, now, author, notices, setView,
  onArticle, onMeal, onTask, onOpenTask, onCompleteTask,
}: {
  itemCount: number;
  recipeCount: number;
  coffeeCount: number | null;
  tasks: HouseholdTask[];
  now: number;
  author: CommentAuthor | null;
  notices: NoticeState;
  setView: (view: View) => void;
  onArticle: () => void;
  onMeal: () => void;
  onTask: () => void;
  onOpenTask: (task: HouseholdTask) => void;
  onCompleteTask: (task: HouseholdTask) => void;
}) {
  const today = berlinNow(now).slice(0, 10);
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const due = tasks.flatMap((task) => {
    if (task.done || !task.dueDate || task.dueDate > today) return [];
    const at = taskDueAt(task);
    return at === null ? [] : [{ task, at }];
  }).sort((a, b) => a.at - b.at);
  const tiles = [
    { view: "shopping", label: "Einkaufszettel", detail: `${itemCount} offen`, icon: ShoppingBasket, notices: <>
      <HomeNotice state={notices} kind="new-item" prefix="item" label="Neu" />
      <HomeNotice state={notices} kind="purchased" prefix="purchase" label="Eingekauft" />
    </> },
    { view: "recipes", label: "Kochbuch", detail: recipeCount === 1 ? "1 Rezept" : `${recipeCount} Rezepte`, icon: BookOpen,
      notices: describeNotices(notices, "recipes").map((label) => <span className="home-tile-notice" key={label}>{label}</span>) },
    { view: "tasks", label: "Aufgaben", detail: `${due.length} fällig`, icon: ClipboardCheck, notices: <>
      <HomeNotice state={notices} kind="new-task" prefix="task" label="Neu" />
      <HomeNotice state={notices} kind="completed-task" prefix="done" label="Erledigt" />
      {describeNotices(notices, "tasks").filter((label) => /Kommentar|Foto/.test(label))
        .map((label) => <span className="home-tile-notice" key={label}>{label}</span>)}
    </> },
    { view: "diary", label: "Tagebuch", detail: "Einträge ansehen", icon: NotebookPen },
    { view: "coffee", label: "Kaffee", detail: coffeeCount === null ? "Sammlung öffnen" : coffeeCount === 1 ? "1 Sorte" : `${coffeeCount} Sorten`, icon: Coffee },
    { view: "settings", label: "Einstellungen", detail: "Gerät & Konto", icon: Settings },
  ] as const;
  const actions = [
    { label: "Artikel", run: onArticle },
    { label: "Mahlzeit", run: onMeal },
    { label: "Aufgabe", run: onTask },
  ];

  return (
    <section className="home-surface" aria-labelledby="home-title">
      <section aria-labelledby="home-title">
        <time className="home-date" dateTime={today}>{berlinDay.format(now)}</time>
        <div className="home-heading">
          <h1 id="home-title">Heute</h1>
          <button className="home-link" type="button" onClick={() => setView("tasks")}>
            Alle Aufgaben <ChevronRight aria-hidden="true" />
          </button>
        </div>
        {due.length ? (
          <ul className="home-panel home-due-list">
            {due.slice(0, 3).map(({ task, at }) => {
              const person = taskPerson(task.assignee);
              const overdue = at <= now;
              const dueLabel = task.dueDate === today
                ? task.dueTime ? (overdue ? `Seit ${task.dueTime} Uhr überfällig` : `Heute um ${task.dueTime} Uhr`) : "Heute fällig"
                : task.dueDate === yesterday ? "Seit gestern überfällig" : `Überfällig seit ${shortDay.format(at)}`;
              return <li className="home-due-row" key={task.id}>
                <button className="home-complete" type="button" aria-label={`${task.title} erledigen`} onClick={() => onCompleteTask(task)}>
                  <span><Check aria-hidden="true" /></span>
                </button>
                <button className="home-task" type="button" onClick={() => onOpenTask(task)}>
                  <strong>{task.title}</strong>
                  <span className={overdue ? "home-overdue" : undefined}>{dueLabel}</span>
                </button>
                <span className="home-assignee">{author === person ? "Für mich" : person}</span>
              </li>;
            })}
          </ul>
        ) : <p className="home-panel home-empty">Keine Aufgaben für heute fällig.</p>}
      </section>

      <section className="home-section" aria-labelledby="home-quick-title">
        <h2 id="home-quick-title">Schnell hinzufügen</h2>
        <div className="home-quick">
          {actions.map(({ label, run }) => (
            <button type="button" key={label} aria-label={`${label} hinzufügen`} onClick={run}><Plus aria-hidden="true" />{label}</button>
          ))}
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-overview-title">
        <h2 id="home-overview-title">Übersicht</h2>
        <div className="home-grid">
          {tiles.map(({ view, label, detail, icon: Icon, ...tile }) => (
            <button className={`home-tile home-tile--${view}`} key={view} type="button" onClick={() => setView(view)}>
              <span className="home-tile-icon"><Icon aria-hidden="true" /></span>
              <span className="home-tile-copy">
                <strong>{label}</strong>
                <span>{detail}</span>
                {"notices" in tile && tile.notices}
              </span>
            </button>
          ))}
        </div>
      </section>

      <HouseholdActivity />
    </section>
  );
}
