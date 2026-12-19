import { useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { suggestShoppingNames } from "@/lib/shopping-similarity";

export function ShoppingNameField({
  name, knownNames, onNameChange, onAdd, icon, addButton,
}: {
  name: string;
  knownNames: readonly string[];
  onNameChange: (name: string) => void;
  onAdd?: () => void;
  icon: ReactNode;
  addButton: ReactNode;
}) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = focused && onAdd ? suggestShoppingNames(name, knownNames) : [];
  const expanded = suggestions.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  function choose(suggestion: string) {
    onNameChange(suggestion);
    setActive(-1);
  }

  return <>
    <div className="product-name-entry">
      {icon}
      <Input
        id="item-name"
        role={onAdd ? "combobox" : undefined}
        aria-autocomplete={onAdd ? "list" : undefined}
        aria-expanded={onAdd ? expanded : undefined}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={suggestions[active] ? optionId(active) : undefined}
        autoComplete={onAdd ? "off" : undefined}
        value={name}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(-1);
        }}
        onChange={(event) => {
          onNameChange(event.target.value);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (!onAdd || event.nativeEvent.isComposing) return;
          if (expanded && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            const start = suggestions[active] ? active : step === 1 ? -1 : 0;
            setActive((start + step + suggestions.length) % suggestions.length);
          }
          if (event.key === "Enter" && !event.repeat) {
            event.preventDefault();
            const suggestion = suggestions[active];
            if (suggestion) choose(suggestion);
            else onAdd();
          }
        }}
        placeholder="z. B. Tomaten"
        autoFocus={!name.trim()}
      />
      {addButton}
    </div>
    {expanded && (
      <div id={listId} className="product-name-options" role="listbox" aria-label="Bekannte Artikel">
        {suggestions.map((suggestion, index) => (
          <button
            key={suggestion}
            id={optionId(index)}
            type="button"
            role="option"
            aria-selected={index === active}
            tabIndex={-1}
            title={suggestion}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(suggestion)}
          >
            <span>{suggestion}</span>
          </button>
        ))}
      </div>
    )}
  </>;
}
