import { useState } from "react";
import {
  initialItems,
  seedRecent,
  initialPantry,
  seedPurchaseHistory,
  type ShoppingItem,
  type ShoppingSort,
} from "./model";

export function useShoppingState() {
  const [items, setItems] = useState(initialItems);
  const [recent, setRecent] = useState(seedRecent);
  const [recipeRecent, setRecipeRecent] = useState<ShoppingItem[]>([]);
  const [pantry, setPantry] = useState(initialPantry);
  const [purchaseHistory, setPurchaseHistory] = useState(seedPurchaseHistory);
  const [openShelves, setOpenShelves] = useState<Record<string, boolean>>({
    recent: false,
    recipeRecent: false,
    frequent: false,
    pantry: false,
    taskDone: false,
  });
  const [sortMode, setSortMode] = useState<ShoppingSort>("custom");
  const [pantryDialog, setPantryDialog] = useState(false);
  const [itemDialog, setItemDialog] = useState(false);
  const [iconDialog, setIconDialog] = useState(false);
  return {
    data: {
      items,
      setItems,
      recent,
      setRecent,
      recipeRecent,
      setRecipeRecent,
      pantry,
      setPantry,
      purchaseHistory,
      setPurchaseHistory,
    },
    preferences: { openShelves, setOpenShelves, sortMode, setSortMode },
    navigation: { pantryDialog, setPantryDialog, itemDialog, setItemDialog, iconDialog, setIconDialog },
  };
}
