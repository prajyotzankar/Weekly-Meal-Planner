import React, { useEffect, useMemo, useState } from "react";
import { normalizeName, toTitleCase } from "../lib/names.js";

const MEAL_LISTS = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch_dinner", label: "Lunch & Dinner" },
];

function sortDishes(dishes) {
  return [...dishes].sort((first, second) =>
    first.meal_list.localeCompare(second.meal_list) || first.name.localeCompare(second.name),
  );
}

export default function DishCatalogPage({ dishes, busy, onSave }) {
  const [draftDishes, setDraftDishes] = useState(() => sortDishes(dishes));
  const [newNames, setNewNames] = useState({ breakfast: "", lunch_dinner: "" });
  const [expandedLists, setExpandedLists] = useState({ breakfast: true, lunch_dinner: true });
  const [editingLists, setEditingLists] = useState({ breakfast: false, lunch_dinner: false });
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setDraftDishes(sortDishes(dishes));
  }, [dishes]);

  const hasChanges = useMemo(
    () => JSON.stringify(sortDishes(draftDishes)) !== JSON.stringify(sortDishes(dishes)),
    [draftDishes, dishes],
  );
  const isAnyListEditing = Object.values(editingLists).some(Boolean);

  function updateDish(index, field, value) {
    setSaveError("");
    setDraftDishes((current) => current.map((dish, dishIndex) => (
      dishIndex === index ? { ...dish, [field]: value } : dish
    )));
  }

  function addDish(event, mealList) {
    event.preventDefault();
    const name = toTitleCase(newNames[mealList]);
    if (!name) return;
    setSaveError("");
    setDraftDishes((current) => sortDishes([
      ...current,
      { name, meal_list: mealList },
    ]));
    setNewNames((current) => ({ ...current, [mealList]: "" }));
    setExpandedLists((current) => ({ ...current, [mealList]: true }));
  }

  function deleteDish(index) {
    setSaveError("");
    setDraftDishes((current) => current.filter((_dish, dishIndex) => dishIndex !== index));
  }

  async function saveDishes() {
    setSaveError("");
    const cleanedDishes = sortDishes(draftDishes.map((dish) => ({
      ...dish,
      name: toTitleCase(dish.name),
    })));
    const uniqueNames = new Set();
    for (const dish of cleanedDishes) {
      if (!dish.name) {
        setSaveError("Dish names cannot be empty.");
        return;
      }
      const key = `${dish.meal_list}:${normalizeName(dish.name)}`;
      if (uniqueNames.has(key)) {
        const listLabel = MEAL_LISTS.find((list) => list.value === dish.meal_list)?.label;
        setSaveError(`“${dish.name}” appears more than once in ${listLabel}.`);
        return;
      }
      uniqueNames.add(key);
    }

    try {
      const savedDishes = await onSave(cleanedDishes);
      setDraftDishes(sortDishes(savedDishes ?? cleanedDishes));
      setEditingLists({ breakfast: false, lunch_dinner: false });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save the dish lists.");
    }
  }

  const groupedDishes = MEAL_LISTS.map((list) => ({
    ...list,
    dishes: draftDishes
      .map((dish, index) => ({ ...dish, index }))
      .filter((dish) => dish.meal_list === list.value),
  }));

  return (
    <>
      {saveError && <div className="feedback feedback-error" role="alert">{saveError}</div>}

      <section className="week-heading catalog-heading" aria-labelledby="catalog-title">
        <div>
          <p className="eyebrow">HOUSEHOLD SETTINGS</p>
          <h2 id="catalog-title">Your Dishes</h2>
        </div>
        <p className="catalog-summary">{draftDishes.length} dishes</p>
      </section>

      <div className="dish-groups">
        {groupedDishes.map(({ value, label, dishes: group }) => {
          const editing = editingLists[value];
          const groupHeadingId = `group-${value}`;
          return (
            <section className="dish-group" key={value} aria-labelledby={groupHeadingId}>
              <div className="dish-group-heading">
                <button
                  className="accordion-toggle dish-group-toggle"
                  type="button"
                  aria-expanded={expandedLists[value]}
                  aria-controls={`dish-panel-${value}`}
                  onClick={() => setExpandedLists((current) => ({
                    ...current,
                    [value]: !current[value],
                  }))}
                >
                  <span id={groupHeadingId}>{label}</span>
                  <span className="catalog-summary">{group.length} {group.length === 1 ? "dish" : "dishes"}</span>
                  <span className="accordion-chevron" aria-hidden="true">{expandedLists[value] ? "−" : "+"}</span>
                </button>
                <div className="accordion-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setEditingLists({
                        breakfast: value === "breakfast",
                        lunch_dinner: value === "lunch_dinner",
                      });
                      setExpandedLists((current) => ({ ...current, [value]: true }));
                    }}
                    disabled={busy || isAnyListEditing}
                  >
                    Edit
                  </button>
                  <button className="primary-button" type="button" onClick={saveDishes} disabled={busy || !editing}>
                    {busy && editing ? "Saving…" : "Save"}
                  </button>
                  {editing && (
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => {
                        setDraftDishes(sortDishes(dishes));
                        setEditingLists({ breakfast: false, lunch_dinner: false });
                        setSaveError("");
                      }}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              {expandedLists[value] && (
                <div className="dish-accordion-panel" id={`dish-panel-${value}`}>
                  {group.length ? (
                    <ul className="dish-list">
                      {group.map((dish) => (
                        <li className="dish-item" key={dish.id ?? `${dish.index}-${dish.name}`}>
                          {editing ? (
                            <>
                              <label className="sr-only" htmlFor={`dish-name-${dish.index}`}>Dish name</label>
                              <input
                                id={`dish-name-${dish.index}`}
                                type="text"
                                maxLength={100}
                                value={dish.name}
                                onChange={(event) => updateDish(dish.index, "name", event.target.value)}
                                onBlur={(event) => updateDish(dish.index, "name", toTitleCase(event.target.value))}
                                aria-label={`${label} dish name`}
                              />
                              <label className="sr-only" htmlFor={`dish-list-${dish.index}`}>Meal list</label>
                              <select
                                id={`dish-list-${dish.index}`}
                                value={dish.meal_list}
                                onChange={(event) => updateDish(dish.index, "meal_list", event.target.value)}
                                aria-label={`${dish.name || "Dish"} category`}
                              >
                                {MEAL_LISTS.map((list) => (
                                  <option key={list.value} value={list.value}>{list.label}</option>
                                ))}
                              </select>
                              <button
                                className="delete-dish-button"
                                type="button"
                                onClick={() => deleteDish(dish.index)}
                                aria-label={`Delete ${dish.name || "unnamed dish"}`}
                                disabled={busy}
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <span>{dish.name}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-dish-list">No dishes yet. Edit this list to add one.</p>
                  )}
                  {editing && (
                    <form
                      className="add-dish-form dish-group-add-form"
                      onSubmit={(event) => {
                        addDish(event, value);
                      }}
                    >
                      <label className="sr-only" htmlFor={`new-dish-${value}`}>New {label.toLowerCase()} dish name</label>
                      <input
                        id={`new-dish-${value}`}
                        value={newNames[value]}
                        onChange={(event) => {
                          setNewNames((current) => ({ ...current, [value]: event.target.value }));
                        }}
                        placeholder={`Add a ${label.toLowerCase()} dish…`}
                        maxLength={100}
                      />
                      <button className="add-button" type="submit" disabled={busy}>
                        Add dish <span aria-hidden="true">+</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <p className="catalog-hint">
        Edit and save each list separately. Newly added dishes take you to Recipes so you can add their ingredients.
      </p>
      <span className="sr-only" aria-live="polite">{hasChanges ? "Unsaved dish changes." : ""}</span>
    </>
  );
}
