import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DAYS,
  formatWeekRange,
  getCurrentDay,
  getCurrentWeekStart,
} from "../lib/generator.js";
import { isNonVegetarianDish } from "../lib/names.js";

const DAY_LABELS = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

const MEAL_LABELS = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

const FIXED_NON_VEGETARIAN_DINNERS = new Set(["wednesday", "friday", "sunday"]);

function isFixedMeal(day, meal) {
  return (day === "sunday" && meal !== "dinner") ||
    (meal === "dinner" && FIXED_NON_VEGETARIAN_DINNERS.has(day));
}

function cloneMeals(meals) {
  return Object.fromEntries(
    Object.entries(meals).map(([day, dayMeals]) => [day, { ...dayMeals }]),
  );
}

export default function WeeklyPlanPage({
  chart,
  dishes,
  session,
  busy,
  loading,
  onGenerate,
  onSave,
  onOpenLogin,
}) {
  const [editing, setEditing] = useState(false);
  const [draftMeals, setDraftMeals] = useState(null);
  const [validationError, setValidationError] = useState("");
  const today = useMemo(() => getCurrentDay(), []);
  const [mobileDayIndex, setMobileDayIndex] = useState(() => {
    const index = DAYS.indexOf(today);
    return index === -1 ? 0 : index;
  });
  const [mobileTransition, setMobileTransition] = useState(null);
  const touchStartX = useRef(null);
  const transitionTimeout = useRef(null);
  const breakfastDishes = dishes.filter((dish) => (
    dish.meal_list === "breakfast" && !isNonVegetarianDish(dish)
  ));
  const lunchDinnerDishes = dishes.filter((dish) => (
    dish.meal_list === "lunch_dinner" && !isNonVegetarianDish(dish)
  ));

  useEffect(
    () => () => {
      if (transitionTimeout.current !== null) {
        window.clearTimeout(transitionTimeout.current);
      }
    },
    [],
  );

  function startEditing() {
    setDraftMeals(cloneMeals(chart.meals));
    setValidationError("");
    setEditing(true);
  }

  function cancelEditing() {
    setDraftMeals(null);
    setValidationError("");
    setEditing(false);
  }

  function updateMeal(day, meal, value) {
    setValidationError("");
    setDraftMeals((current) => ({
      ...current,
      [day]: { ...current[day], [meal]: value },
    }));
  }

  async function saveEdits() {
    const optionsForMeal = (meal) => (
      meal === "breakfast" ? breakfastDishes : lunchDinnerDishes
    ).map((dish) => dish.name);
    const invalidSlot = DAYS.flatMap((day) =>
      Object.keys(MEAL_LABELS)
        .filter((meal) => !isFixedMeal(day, meal))
        .filter((meal) => !optionsForMeal(meal).includes(draftMeals?.[day]?.[meal]))
        .map((meal) => `${DAY_LABELS[day]} ${MEAL_LABELS[meal].toLowerCase()}`),
    )[0];
    if (invalidSlot) {
      setValidationError(`Choose a saved dish for ${invalidSlot} before saving the chart.`);
      return;
    }

    try {
      await onSave(draftMeals, "Weekly chart saved.");
      setEditing(false);
      setDraftMeals(null);
    } catch {
      // The page-level handler displays the save error.
    }
  }

  function navigateMobileDay(direction) {
    if (mobileTransition) return;
    const targetIndex = (mobileDayIndex + direction + DAYS.length) % DAYS.length;
    if (targetIndex === mobileDayIndex) return;

    setMobileTransition({
      direction: direction > 0 ? "next" : "prev",
      targetIndex,
    });
    transitionTimeout.current = window.setTimeout(() => {
      setMobileDayIndex(targetIndex);
      setMobileTransition(null);
      transitionTimeout.current = null;
    }, 600);
  }

  function finishMobileTransition() {
    if (!mobileTransition) return;
    if (transitionTimeout.current !== null) {
      window.clearTimeout(transitionTimeout.current);
      transitionTimeout.current = null;
    }
    setMobileDayIndex(mobileTransition.targetIndex);
    setMobileTransition(null);
  }

  function handleMealTouchEnd(event) {
    const touchEndX = event.changedTouches[0]?.clientX;
    if (touchStartX.current === null || touchEndX === undefined) return;
    const swipeDistance = touchStartX.current - touchEndX;
    touchStartX.current = null;
    if (Math.abs(swipeDistance) < 45) return;
    navigateMobileDay(swipeDistance > 0 ? 1 : -1);
  }

  return (
    <>
      {validationError && <div className="feedback feedback-error" role="alert">{validationError}</div>}

      <section className="week-heading" aria-labelledby="week-title">
        <div>
          <p className="eyebrow">THE FAMILY MEAL PLAN</p>
          <h2 id="week-title">
            <span>{formatWeekRange(getCurrentWeekStart())}</span>
          </h2>
        </div>
      </section>

      {chart ? (
        <>
          {session && (
            <section className="owner-tools" aria-label="Meal plan controls">
              <div className="chart-actions">
                {editing ? (
                  <>
                    <button className="primary-button" type="button" onClick={saveEdits} disabled={busy}>
                      {busy ? "Saving…" : "Save chart"}
                    </button>
                    <button className="secondary-button" type="button" onClick={cancelEditing} disabled={busy}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button className="secondary-button" type="button" onClick={startEditing}>
                      Edit chart
                    </button>
                    <button className="primary-button" type="button" onClick={onGenerate} disabled={busy}>
                      {busy ? "Saving…" : "↻  Generate new chart"}
                    </button>
                  </>
                )}
              </div>
            </section>
          )}

          <section
            className={`meal-grid${editing ? " is-editing" : ""}`}
            id="weekly-meals"
            aria-label="Weekly meals"
            onTouchStart={(event) => {
              touchStartX.current = event.changedTouches[0]?.clientX ?? null;
            }}
            onTouchEnd={handleMealTouchEnd}
            onTouchCancel={() => {
              touchStartX.current = null;
            }}
          >
            {DAYS.map((day, dayIndex) => {
              const isCurrentDay = dayIndex === mobileDayIndex;
              const isIncomingDay = dayIndex === mobileTransition?.targetIndex;
              const cardClasses = [
                "day-card",
                day === "sunday" && "sunday-card",
                day === today && "today-card",
                (isCurrentDay || isIncomingDay) && "mobile-visible-card",
                isCurrentDay && mobileTransition && `cube-out-${mobileTransition.direction}`,
                isIncomingDay && mobileTransition && `cube-in-${mobileTransition.direction}`,
              ].filter(Boolean).join(" ");

              return (
                <article
                  className={cardClasses}
                  key={day}
                  onAnimationEnd={isCurrentDay && mobileTransition ? finishMobileTransition : undefined}
                >
                  <div className="day-card-heading">
                    <h3>{DAY_LABELS[day]}</h3>
                    <div className="day-tags">
                      {day === today && <span className="today-tag">TODAY</span>}
                      {day === "sunday" && <span className="day-tag">FIXED</span>}
                    </div>
                  </div>
                  <div className="meal-list">
                    {Object.entries(MEAL_LABELS).map(([meal, label]) => {
                      const fixed = isFixedMeal(day, meal);
                      const mealName = (editing ? draftMeals : chart.meals)?.[day]?.[meal] ?? "";
                      const options = meal === "breakfast" ? breakfastDishes : lunchDinnerDishes;
                      return (
                        <div className="meal-row" key={meal}>
                          <span className="meal-icon" aria-hidden="true">
                            {meal === "breakfast" ? "☼" : meal === "lunch" ? "◒" : "☾"}
                          </span>
                          <div className="meal-copy">
                            <span className="meal-label">{label}</span>
                            {editing && !fixed ? (
                              <select
                                className="chart-dish-select"
                                aria-label={`${DAY_LABELS[day]} ${label}`}
                                value={mealName}
                                onChange={(event) => updateMeal(day, meal, event.target.value)}
                              >
                                <option value="">Choose a dish</option>
                                {options.map((dish) => (
                                  <option key={dish.name} value={dish.name}>{dish.name}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={`meal-name${fixed ? " fixed-name" : ""}`}>{mealName || "Not set"}</span>
                            )}
                          </div>
                          {fixed && <span className="fixed-indicator" title="Fixed meal">•</span>}
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </section>
          <nav className="mobile-day-nav" aria-label="Browse meal days">
            <button
              type="button"
              aria-label="Previous day"
              aria-controls="weekly-meals"
              onClick={() => navigateMobileDay(-1)}
              disabled={mobileTransition !== null}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <span className="mobile-day-label" aria-live="polite">{DAY_LABELS[DAYS[mobileDayIndex]]}</span>
            <button
              type="button"
              aria-label="Next day"
              aria-controls="weekly-meals"
              onClick={() => navigateMobileDay(1)}
              disabled={mobileTransition !== null}
            >
              <span aria-hidden="true">›</span>
            </button>
          </nav>
          <p className="chart-footnote"><span aria-hidden="true">✦</span> Sunday dosa and the midweek chicken dinners are family favourites, kept right where they belong.</p>
        </>
      ) : loading ? (
        <section className="empty-state" aria-live="polite">
          <span className="loading-mark" aria-hidden="true" />
          <p>Setting the table…</p>
        </section>
      ) : (
        <section className="empty-state">
          <span className="empty-icon" aria-hidden="true">✳</span>
          <h3>This week’s chart is waiting</h3>
          <p>Sign in as the household account once to create the first chart. It will then be available here for everyone.</p>
          {!session && (
            <button className="primary-button empty-login-button" type="button" onClick={onOpenLogin}>
              Household login
            </button>
          )}
        </section>
      )}
    </>
  );
}
