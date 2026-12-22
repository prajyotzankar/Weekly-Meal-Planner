import React, { useEffect, useMemo, useState } from "react";
import { normalizeName, toTitleCase } from "../lib/names.js";

function sortIngredients(ingredients) {
  return [...ingredients].sort((first, second) => first.name.localeCompare(second.name));
}

function copyWithFallback(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  const previouslyFocused = document.activeElement;
  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    return document.execCommand?.("copy") ?? false;
  } finally {
    textarea.remove();
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
  }
}

export default function IngredientsPage({
  session,
  ingredients,
  weekIngredients,
  busy,
  onSave,
}) {
  const [draftIngredients, setDraftIngredients] = useState(() => sortIngredients(ingredients));
  const [newName, setNewName] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [saveError, setSaveError] = useState("");
  const [copyNotice, setCopyNotice] = useState("");

  useEffect(() => {
    setDraftIngredients(sortIngredients(ingredients));
  }, [ingredients]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [weekIngredients]);

  const hasChanges = useMemo(
    () => JSON.stringify(sortIngredients(draftIngredients)) !== JSON.stringify(sortIngredients(ingredients)),
    [draftIngredients, ingredients],
  );

  function addIngredient(event) {
    event.preventDefault();
    const name = toTitleCase(newName);
    if (!name) return;
    setSaveError("");
    setDraftIngredients((current) => sortIngredients([...current, { name }]));
    setNewName("");
  }

  function updateIngredient(index, value) {
    setSaveError("");
    setDraftIngredients((current) => current.map((ingredient, ingredientIndex) => (
      ingredientIndex === index ? { ...ingredient, name: value } : ingredient
    )));
  }

  function removeIngredient(index) {
    setSaveError("");
    setDraftIngredients((current) => current.filter((_ingredient, ingredientIndex) => (
      ingredientIndex !== index
    )));
  }

  async function saveIngredients() {
    setSaveError("");
    const cleanedIngredients = sortIngredients(draftIngredients.map((ingredient) => ({
      ...ingredient,
      name: toTitleCase(ingredient.name),
    })));
    const names = new Set();
    for (const ingredient of cleanedIngredients) {
      const normalized = normalizeName(ingredient.name);
      if (!normalized) {
        setSaveError("Ingredient names cannot be empty.");
        return;
      }
      if (names.has(normalized)) {
        setSaveError(`“${ingredient.name}” appears more than once in the ingredient list.`);
        return;
      }
      names.add(normalized);
    }

    try {
      const savedIngredients = await onSave(cleanedIngredients);
      setDraftIngredients(sortIngredients(savedIngredients ?? cleanedIngredients));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save the ingredient list.");
    }
  }

  function toggleSelected(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setCopyNotice("");
  }

  async function copySelectedIngredients() {
    const selectedNames = weekIngredients
      .filter((ingredient) => selectedIds.has(ingredient.id))
      .map((ingredient) => ingredient.name);
    const ingredientsText = selectedNames.join("\n");
    setCopyNotice("");
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(ingredientsText);
          setCopyNotice("Selected ingredients copied.");
          return;
        } catch (clipboardError) {
          if (!copyWithFallback(ingredientsText)) {
            throw new Error(
              clipboardError instanceof Error
                ? `Clipboard copy failed: ${clipboardError.message}`
                : "Clipboard access is unavailable in this browser.",
            );
          }
        }
      } else if (!copyWithFallback(ingredientsText)) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      setCopyNotice("Selected ingredients copied.");
    } catch (error) {
      setCopyNotice(error instanceof Error ? error.message : "Could not copy the ingredients.");
    }
  }

  if (!session) {
    const selectedCount = weekIngredients.filter((ingredient) => selectedIds.has(ingredient.id)).length;
    return (
      <>
        <section className="week-heading catalog-heading" aria-labelledby="ingredients-title">
          <div>
            <p className="eyebrow">THIS WEEK</p>
            <h2 id="ingredients-title">Ingredients</h2>
          </div>
          <p className="catalog-summary">{weekIngredients.length} ingredients</p>
        </section>
        {weekIngredients.length ? (
          <>
            <ul className="shopping-list">
              {weekIngredients.map((ingredient) => (
                <li key={ingredient.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(ingredient.id)}
                      onChange={() => toggleSelected(ingredient.id)}
                    />
                    <span>{ingredient.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="checklist-actions">
              <button
                className="primary-button"
                type="button"
                onClick={copySelectedIngredients}
                disabled={selectedCount === 0}
              >
                Copy selected ingredients
              </button>
              {copyNotice && <span role="status">{copyNotice}</span>}
            </div>
          </>
        ) : (
          <section className="empty-state">
            <h3>No recipe ingredients yet</h3>
            <p>The household user can add recipes to show this week’s ingredients here.</p>
          </section>
        )}
      </>
    );
  }

  return (
    <>
      {saveError && <div className="feedback feedback-error" role="alert">{saveError}</div>}

      <section className="week-heading catalog-heading" aria-labelledby="ingredients-title">
        <div>
          <p className="eyebrow">HOUSEHOLD SETTINGS</p>
          <h2 id="ingredients-title">Your Ingredients</h2>
        </div>
        <p className="catalog-summary">{draftIngredients.length} ingredients</p>
      </section>

      <section className="catalog-tools" aria-label="Add an ingredient">
        <form className="add-dish-form" onSubmit={addIngredient}>
          <label className="sr-only" htmlFor="new-ingredient-name">Ingredient name</label>
          <input
            id="new-ingredient-name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Add an ingredient…"
            maxLength={100}
            required
          />
          <button className="add-button" type="submit" disabled={busy}>
            Add ingredient <span aria-hidden="true">+</span>
          </button>
        </form>
        <button
          className="primary-button"
          type="button"
          onClick={saveIngredients}
          disabled={busy || !hasChanges}
        >
          {busy ? "Saving…" : "Save ingredients"}
        </button>
      </section>

      {draftIngredients.length ? (
        <ul className="ingredient-catalog-list">
          {draftIngredients.map((ingredient, index) => (
            <li className="ingredient-catalog-item" key={ingredient.id ?? `new-${index}`}>
              <label className="sr-only" htmlFor={`ingredient-name-${index}`}>Ingredient name</label>
              <input
                id={`ingredient-name-${index}`}
                value={ingredient.name}
                maxLength={100}
                onChange={(event) => updateIngredient(index, event.target.value)}
                onBlur={(event) => updateIngredient(index, toTitleCase(event.target.value))}
              />
              <button
                className="delete-dish-button"
                type="button"
                onClick={() => removeIngredient(index)}
                aria-label={`Remove ${ingredient.name}`}
                disabled={busy}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-dish-list">No ingredients yet. Add one above.</p>
      )}
      <p className="catalog-hint">Changes stay on this page until you save. An ingredient used by a recipe cannot be deleted.</p>
    </>
  );
}
