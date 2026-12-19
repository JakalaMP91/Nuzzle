import { useMemo, useState } from "react";
import { ShoppingBasket } from "lucide-react";
import { productKey, suggestionScore, type ShoppingItem, type PurchaseRecord } from "./model";
import { SuggestionRow } from "./shopping-rows";

const randomSeed = () => Math.floor(Math.random() * 2147483647);

export function Rediscover({
  items,
  purchaseHistory,
  now,
  addSuggestion,
  edit,
}: {
  items: ShoppingItem[];
  purchaseHistory: PurchaseRecord[];
  now: number;
  addSuggestion: (item: ShoppingItem) => void;
  edit: (record: PurchaseRecord) => void;
}) {
  const [suggestionSeed, setSuggestionSeed] = useState(randomSeed);
  const rediscover = useMemo(() => {
    const onList = new Set(items.map((item) => productKey(item.name)));
    const newest = new Map<string, PurchaseRecord>();
    purchaseHistory.forEach((record) => {
      const key = productKey(record.item.name);
      if (!newest.has(key) || newest.get(key)!.checkedAt < record.checkedAt) newest.set(key, record);
    });
    const cutoff = now - 45 * 86400000;
    return [...newest.values()]
      .filter((record) => record.checkedAt < cutoff && !onList.has(productKey(record.item.name)))
      .sort((a, b) => suggestionScore(a.item.name, suggestionSeed) - suggestionScore(b.item.name, suggestionSeed))
      .slice(0, 4);
  }, [items, purchaseHistory, suggestionSeed, now]);

  return (
    <aside className="today-card rediscover-card">
      <div className="today-icon">
        <ShoppingBasket />
      </div>
      <p className="eyebrow">Wiederentdecken</p>
      <h2>Lange nicht gekauft</h2>
      <p>Schon einmal abgehakt, seit einer Weile nicht mehr auf der Liste.</p>
      <div className="rediscover-grid">
        {rediscover.map((record) => (
          <SuggestionRow item={record.item} onAdd={addSuggestion} onEdit={() => edit(record)} key={record.id} />
        ))}
        {rediscover.length === 0 && <span className="rediscover-empty">Gerade keine passenden Vorschläge.</span>}
      </div>
      {rediscover.length > 1 && (
        <button className="rediscover-refresh" type="button" onClick={() => setSuggestionSeed(randomSeed())}>
          Andere zeigen
        </button>
      )}
    </aside>
  );
}
