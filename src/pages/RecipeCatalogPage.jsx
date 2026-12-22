import React, { useEffect, useMemo, useState } from "react";

function groupRecipes(recipes) {
  return recipes.reduce((grouped, recipe) => {
    const ingredientIds = grouped.get(recipe.dish_id) ?? [];
    ingredientIds.push(recipe.ingredient_id);
    grouped.set(recipe.dish_id, ingredientIds);
    return grouped;
  }, new Map());
}

export default function RecipeCatalogPage({
  dishes,
  ingredients,
  recipes,
  focusDishIds,
  busy,
  onSave,
}) {
  const recipesByDish = useMemo(() => groupRecipes(recipes), [recipes]);
  const [expandedDishes, setExpandedDishes] = useState(() => new Set(focusDishIds));
  const [editingDishId, setEditingDishId] = useState(null);
  const [draftIngredientIds, setDraftIngredientIds] = useState([]);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (focusDishIds.length) {
      setExpandedDishes((current) => new Set([...current, ...focusDishIds]));
    }
  }, [focusDishIds]);

  function toggleExpanded(dishId) {
    setExpandedDishes((current) => {
      const next = new Set(current);
      if (next.has(dishId)) next.delete(dishId);
      else next.add(dishId);
      return next;
    });
  }

  function startEditing(dish) {
    setSaveError("");
    setEditingDishId(dish.id);
    setDraftIngredientIds([...(recipesByDish.get(dish.id) ?? [])]);
  }

  function cancelEditing() {
    setEditingDishId(null);
    setDraftIngredientIds([]);
    setSaveError("");
  }

  function addIngredientRow() {
    if (draftIngredientIds.length < 10) {
      setDraftIngredientIds((current) => [...current, ""]);
    }
  }

  function updateIngredient(index, value) {
    setDraftIngredientIds((current) => current.map((ingredientId, rowIndex) => (
      rowIndex === index ? value : ingredientId
    )));
    setSaveError("");
  }

  function removeIngredient(index) {
    setDraftIngredientIds((current) => current.filter((_ingredientId, rowIndex) => (
      rowIndex !== index
    )));
  }

  async function saveRecipe(dish) {
    setSaveError("");
    const ingredientIds = draftIngredientIds.filter(Boolean);
    if (ingredientIds.length !== draftIngredientIds.length) {
      setSaveError("Choose an ingredient for each row or remove the empty row.");
      return;
    }
    if (ingredientIds.length > 10) {
      setSaveError("A recipe can have at most 10 ingredients.");
      return;
    }
    if (new Set(ingredientIds).size !== ingredientIds.length) {
      setSaveError("Choose each ingredient only once.");
      return;
    }
    try {
      await onSave(dish.id, ingredientIds);
      setEditingDishId(null);
      setDraftIngredientIds([]);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save this recipe.");
    }
  }

  return (
    <>
      {saveError && <div className="feedback feedback-error" role="alert">{saveError}</div>}

      <section className="week-heading catalog-heading" aria-labelledby="recipes-title">
        <div>
          <p className="eyebrow">HOUSEHOLD SETTINGS</p>
          <h2 id="recipes-title">Recipes</h2>
        </div>
        <p className="catalog-summary">{dishes.length} dishes</p>
      </section>

      {dishes.length ? (
        <div className="recipe-accordions">
          {dishes.map((dish) => {
            const isExpanded = expandedDishes.has(dish.id);
            const isEditing = editingDishId === dish.id;
            const savedIngredientIds = recipesByDish.get(dish.id) ?? [];
            return (
              <section className="recipe-accordion" key={dish.id}>
                <div className="recipe-accordion-heading">
                  <button
                    className="accordion-toggle"
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`recipe-panel-${dish.id}`}
                    onClick={() => toggleExpanded(dish.id)}
                  >
                    <span>{dish.name}</span>
                    <span className="accordion-chevron" aria-hidden="true">{isExpanded ? "−" : "+"}</span>
                  </button>
                  <div className="accordion-actions">
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => startEditing(dish)}
                      disabled={busy || editingDishId !== null}
                    >
                      Edit
                    </button>
                    <button
                      className="primary-button"
                      type="button"
                      onClick={() => saveRecipe(dish)}
                      disabled={busy || !isEditing}
                    >
                      {busy && isEditing ? "Saving…" : "Save"}
                    </button>
                    {isEditing && (
                      <button className="secondary-button" type="button" onClick={cancelEditing} disabled={busy}>
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
                {isExpanded && (
                  <div className="recipe-accordion-panel" id={`recipe-panel-${dish.id}`}>
                    {isEditing ? (
                      <>
                        {draftIngredientIds.length ? (
                          <ul className="recipe-ingredient-list">
                            {draftIngredientIds.map((ingredientId, index) => {
                              const selectedIds = new Set(draftIngredientIds.filter(Boolean));
                              return (
                                <li key={`${dish.id}-ingredient-${index}`}>
                                  <label className="sr-only" htmlFor={`recipe-${dish.id}-${index}`}>
                                    Ingredient {index + 1} for {dish.name}
                                  </label>
                                  <select
                                    id={`recipe-${dish.id}-${index}`}
                                    value={ingredientId}
                                    onChange={(event) => updateIngredient(index, event.target.value)}
                                  >
                                    <option value="">Choose an ingredient</option>
                                    {ingredients.map((ingredient) => (
                                      <option
                                        key={ingredient.id}
                                        value={ingredient.id}
                                        disabled={selectedIds.has(ingredient.id) && ingredient.id !== ingredientId}
                                      >
                                        {ingredient.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    className="delete-dish-button"
                                    type="button"
                                    onClick={() => removeIngredient(index)}
                                    aria-label={`Remove ingredient ${index + 1} from ${dish.name}`}
                                  >
                                    Remove
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="empty-dish-list">No ingredients selected yet.</p>
                        )}
                        <button
                          className="add-button"
                          type="button"
                          onClick={addIngredientRow}
                          disabled={draftIngredientIds.length >= 10 || ingredients.length === 0}
                        >
                          Add ingredient <span aria-hidden="true">+</span>
                        </button>
                        {ingredients.length === 0 && (
                          <p className="catalog-hint">Add ingredients to the master list before editing recipes.</p>
                        )}
                      </>
                    ) : (
                      savedIngredientIds.length ? (
                        <ul className="recipe-readonly-list">
                          {savedIngredientIds.map((ingredientId) => {
                            const ingredient = ingredients.find((item) => item.id === ingredientId);
                            return ingredient ? <li key={ingredient.id}>{ingredient.name}</li> : null;
                          })}
                        </ul>
                      ) : (
                        <p className="empty-dish-list">No ingredients have been added to this recipe.</p>
                      )
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <section className="empty-state">
          <h3>No dishes yet</h3>
          <p>Add dishes in the Dishes tab before creating recipes.</p>
        </section>
      )}
    </>
  );
}
