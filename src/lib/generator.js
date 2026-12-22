const DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const FIXED_NON_VEGETARIAN_DINNERS = new Set([
  "wednesday",
  "friday",
  "sunday",
]);

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed) {
  let state = seed;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function normalize(name) {
  return name.trim().toLocaleLowerCase();
}

function uniqueNames(items) {
  return [...new Map(items.map((item) => [normalize(item.name), item.name])).values()];
}

export function generateWeeklyMeals({ weekStart, generation, breakfastDishes, vegDishes }) {
  const random = createRandom(hashString(`${weekStart}-${generation}`));
  const breakfasts = uniqueNames(
    breakfastDishes.filter((dish) => normalize(dish.name) !== "dosa"),
  );
  const vegetarianDishes = uniqueNames(vegDishes);

  if (breakfasts.length < 6) {
    throw new Error("Add at least six non-Dosa breakfast dishes before generating a chart.");
  }
  if (vegetarianDishes.length < 10) {
    throw new Error("Add at least ten lunch and dinner dishes before generating a chart.");
  }

  const selectedBreakfasts = shuffled(breakfasts, random).slice(0, 6);
  const selectedVegetarianDishes = shuffled(vegetarianDishes, random).slice(0, 10);
  const breakfastSlots = shuffled(DAYS.slice(0, 6), random);
  const vegetarianSlots = shuffled(
    DAYS.flatMap((day) => {
      if (day === "sunday") return [];
      return FIXED_NON_VEGETARIAN_DINNERS.has(day)
        ? [`${day}.lunch`]
        : [`${day}.lunch`, `${day}.dinner`];
    }),
    random,
  );
  const generatedBreakfasts = Object.fromEntries(
    breakfastSlots.map((day, index) => [day, selectedBreakfasts[index]]),
  );
  const generatedVegetarianMeals = Object.fromEntries(
    vegetarianSlots.map((slot, index) => [slot, selectedVegetarianDishes[index]]),
  );

  return Object.fromEntries(
    DAYS.map((day) => [
      day,
      {
        breakfast: day === "sunday" ? "Dosa" : generatedBreakfasts[day],
        lunch:
          day === "sunday"
            ? "Dosa"
            : generatedVegetarianMeals[`${day}.lunch`],
        dinner: FIXED_NON_VEGETARIAN_DINNERS.has(day)
          ? "Chicken / Non-Veg"
          : generatedVegetarianMeals[`${day}.dinner`],
      },
    ]),
  );
}

export function getCurrentWeekStart(now = new Date()) {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

export function getCurrentDay(now = new Date()) {
  return DAYS[(now.getDay() + 6) % 7];
}

export function formatWeekRange(weekStart) {
  const start = new Date(`${weekStart}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const formatter = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${formatter.format(start)} – ${formatter.format(end)}`;
}

export { DAYS };
