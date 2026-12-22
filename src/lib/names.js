export function toTitleCase(value) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase()
    .replace(/(^|[\s/-])(\p{L})/gu, (_match, separator, letter) => (
      `${separator}${letter.toLocaleUpperCase()}`
    ));
}

export function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function isNonVegetarianDish(dish) {
  return Boolean(dish.is_non_vegetarian) || normalizeName(dish.name) === "chicken";
}
