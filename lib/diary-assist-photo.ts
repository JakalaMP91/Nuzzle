export const maxMealPhotos = 4;
export const maxMealPhotoDescription = 500;
export const maxMealPhotoFileBytes = 25_000_000;
export const maxMealPhotoPayloadChars = 6_600_000;
export const mealPhotoCategories = {
  portion: "Portion",
  ingredients: "Einzelzutaten",
  recipe: "Rezept",
  custom: "Freitext",
} as const;
export type MealPhotoCategory = keyof typeof mealPhotoCategories;
