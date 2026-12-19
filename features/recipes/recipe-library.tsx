import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Clock3, Heart, Search, Settings, Star, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findRecipeCategory, recipeFilters } from "@/lib/recipe-categories";
import { madeCount, sortRecipes, unfamiliarRecipeIds, type RecipeSort } from "@/lib/recipe-library";
import { recipeIcons, type Recipe } from "./model";
import { RecipeSourceLine } from "./recipe-details";

function CategoryStrip({
  categories,
  category,
  onSelect,
}: {
  categories: string[];
  category: string;
  onSelect: (category: string) => void;
}) {
  const pointer = useRef<{ pointerId: number; x: number; scrollLeft: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);

  return (
    <div
      className="category-strip"
      aria-label="Rezeptkategorien"
      onClickCapture={(event) => {
        if (suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        pointer.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          scrollLeft: event.currentTarget.scrollLeft,
          dragging: false,
        };
      }}
      onPointerMove={(event) => {
        const gesture = pointer.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        const delta = event.clientX - gesture.x;
        if (Math.abs(delta) > 5 && !gesture.dragging) {
          gesture.dragging = true;
          suppressClick.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (gesture.dragging) event.currentTarget.scrollLeft = gesture.scrollLeft - delta;
      }}
      onPointerUp={() => {
        pointer.current = null;
        window.setTimeout(() => {
          suppressClick.current = false;
        }, 0);
      }}
      onPointerCancel={() => {
        pointer.current = null;
        suppressClick.current = false;
      }}
    >
      {categories.map((entry) => (
        <button
          key={entry}
          type="button"
          className={category === entry ? "active" : ""}
          onClick={() => onSelect(entry)}
        >
          {entry}
        </button>
      ))}
    </div>
  );
}

function RecipeCard({
  recipe,
  isNew,
  open,
  toggleFavorite,
}: {
  recipe: Recipe;
  isNew: boolean;
  open: (id: string) => void;
  toggleFavorite: (recipe: Recipe) => void;
}) {
  const Icon = recipeIcons[recipe.icon];
  const made = madeCount(recipe);

  return (
    <article className="recipe-card">
      <div
        className="recipe-card-main"
        role="button"
        tabIndex={0}
        onClick={() => open(recipe.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open(recipe.id);
          }
        }}
      >
        <div className={`recipe-visual ${recipe.image ? "has-image" : `recipe-visual--${recipe.icon}`}`}>
          {recipe.image ? <img src={recipe.image} alt={recipe.title} /> : <Icon />}
          {(made > 0 || isNew) && (
            <span className={made ? "made-badge" : "made-badge new-marker"}>
              {made ? `${made}× zubereitet` : "Neu"}
            </span>
          )}
        </div>
        <div className="recipe-copy">
          <div className="recipe-tags">
            {recipe.favorite && (
              <span>
                <Heart />
                Liebling
              </span>
            )}
          </div>
          <h2>{recipe.title}</h2>
          <p>{recipe.description}</p>
          <div className="recipe-meta">
            {recipe.minutes != null && (
              <span>
                <Clock3 />
                {recipe.minutes} Min.
              </span>
            )}
            {recipe.servings != null && (
              <span>
                <UsersRound />
                {recipe.servings}
              </span>
            )}
            {recipe.rating > 0 && (
              <span className="recipe-score" aria-label={`${recipe.rating} von 5 Sternen`}>
                <Star aria-hidden="true" />
                {recipe.rating}/5
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="recipe-card-source">
        <RecipeSourceLine recipe={recipe} />
      </div>
      <button
        className={`favorite-button ${recipe.favorite ? "active" : ""}`}
        type="button"
        aria-label={
          recipe.favorite
            ? `${recipe.title} aus Lieblingsrezepten entfernen`
            : `${recipe.title} zu Lieblingsrezepten hinzufügen`
        }
        onClick={() => toggleFavorite(recipe)}
      >
        <Heart />
      </button>
    </article>
  );
}

export function RecipeLibrary({
  recipes,
  viewer,
  seen,
  categories,
  controls,
  actions,
}: {
  recipes: Recipe[];
  viewer: string | null;
  seen: {
    introducedRecipeIds: string[];
    viewedRecipeIds: string[];
    setIntroducedRecipeIds: Dispatch<SetStateAction<string[]>>;
  };
  categories: string[];
  controls: { query: string; category: string; sort: RecipeSort };
  actions: {
    changeCategory: (category: string) => void;
    changeSort: (sort: RecipeSort) => void;
    manageCategories: () => void;
    openRecipe: (id: string) => void;
    toggleFavorite: (recipe: Recipe) => void;
  };
}) {
  const { query, category, sort } = controls;
  const { introducedRecipeIds, viewedRecipeIds, setIntroducedRecipeIds } = seen;
  // Keep the new-recipe group stable for the current visit, even after opening a card.
  const [seenOnEntry] = useState(() => [...introducedRecipeIds, ...viewedRecipeIds]);
  const newIds = useMemo(() => unfamiliarRecipeIds(recipes, seenOnEntry, viewer), [recipes, seenOnEntry, viewer]);
  useEffect(() => {
    if (newIds.some((id) => !introducedRecipeIds.includes(id))) {
      setIntroducedRecipeIds((current) => [...new Set([...current, ...newIds])]);
    }
  }, [introducedRecipeIds, newIds, setIntroducedRecipeIds]);
  const visibleRecipes = useMemo(
    () =>
      sortRecipes(
        recipes.filter((recipe) => {
          const matchesQuery = `${recipe.title} ${recipe.description} ${recipe.categories.join(" ")}`
            .toLowerCase()
            .includes(query.toLowerCase());
          const matchesCategory =
            category === "Alle" ||
            (category === "Lieblingsrezepte" && recipe.favorite) ||
            Boolean(findRecipeCategory(category, recipe.categories));
          return matchesQuery && matchesCategory;
        }),
        sort,
      ),
    [recipes, query, category, sort],
  );
  const groups = [
    { label: "Neu", recipes: visibleRecipes.filter((recipe) => newIds.includes(recipe.id)) },
    {
      label: newIds.length ? "Weitere Rezepte" : "",
      recipes: visibleRecipes.filter((recipe) => !newIds.includes(recipe.id)),
    },
  ];

  return (
    <section className="recipes-surface" aria-labelledby="recipes-title">
      <div className="recipes-heading">
        <div>
          <p className="eyebrow">Euer Kochbuch</p>
          <h1 id="recipes-title">Rezepte</h1>
          <p>
            {recipes.length} Rezepte · {recipes.reduce((sum, recipe) => sum + madeCount(recipe), 0)}-mal zubereitet
          </p>
        </div>
      </div>
      <div className="recipe-library-controls">
        <label className="recipe-sort">
          Sortierung
          <select value={sort} onChange={(event) => actions.changeSort(event.target.value as RecipeSort)}>
            <option value="chronological">Neueste zuerst</option>
            <option value="alphabetical">Alphabetisch A–Z</option>
          </select>
        </label>
        <Button type="button" variant="outline" onClick={actions.manageCategories}>
          <Settings />
          Kategorien verwalten
        </Button>
      </div>
      <CategoryStrip
        categories={[...recipeFilters, ...categories]}
        category={category}
        onSelect={actions.changeCategory}
      />
      {groups
        .filter((group) => group.recipes.length > 0)
        .map((group) => (
          <section className="recipe-group" key={group.label || "all"} aria-label={group.label || "Rezepte"}>
            {group.label && (
              <div className="section-title">
                <h2>{group.label}</h2>
                {group.label === "Neu" && <span>Von deinem anderen Haushaltsmitglied</span>}
              </div>
            )}
            <div className="recipe-grid">
              {group.recipes.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  isNew={newIds.includes(recipe.id)}
                  open={actions.openRecipe}
                  toggleFavorite={actions.toggleFavorite}
                />
              ))}
            </div>
          </section>
        ))}
      {visibleRecipes.length === 0 && (
        <div className="recipe-empty">
          <Search />
          <strong>Kein passendes Rezept</strong>
          <span>Ändere Suche oder Kategorie.</span>
        </div>
      )}
    </section>
  );
}
