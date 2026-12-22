import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DAYS,
  formatWeekRange,
  generateWeeklyMeals,
  getCurrentDay,
  getCurrentWeekStart,
} from "./lib/generator.js";
import { householdEmail, supabase } from "./lib/supabase.js";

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

const WEEK_START = getCurrentWeekStart();
const THEME_STORAGE_KEY = "weeknight-table-theme";

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [chart, setChart] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [savingChart, setSavingChart] = useState(false);
  const [password, setPassword] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return savedTheme === null
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : savedTheme === "dark";
  });
  const [today] = useState(getCurrentDay);
  const [mobileDayIndex, setMobileDayIndex] = useState(() => {
    const index = DAYS.indexOf(today);
    return index === -1 ? 0 : index;
  });
  const [mobileTransition, setMobileTransition] = useState(null);
  const [dishName, setDishName] = useState("");
  const [dishList, setDishList] = useState("breakfast");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const touchStartX = useRef(null);
  const transitionTimeout = useRef(null);

  useEffect(() => {
    const theme = darkMode ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [darkMode]);

  const breakfastDishes = useMemo(
    () => dishes.filter((dish) => dish.meal_list === "breakfast"),
    [dishes],
  );
  const vegDishes = useMemo(
    () => dishes.filter((dish) => dish.meal_list === "lunch_dinner"),
    [dishes],
  );

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setAuthReady(true);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data: sessionData, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setError(getErrorMessage(sessionError));
        setSession(sessionData.session);
        setAuthReady(true);
      })
      .catch((sessionError) => {
        if (!active) return;
        setError(getErrorMessage(sessionError));
        setAuthReady(true);
      });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(
    () => () => {
      if (transitionTimeout.current !== null) {
        window.clearTimeout(transitionTimeout.current);
      }
    },
    [],
  );

  const loadChart = useCallback(async () => {
    if (!supabase || !authReady) return;
    setLoadingChart(true);
    setError("");
    try {
      const { data: chartRows, error: chartError } = await supabase.rpc(
        "get_current_week_chart",
      );
      if (chartError) throw chartError;
      const savedChart = chartRows?.[0] ?? null;

      if (savedChart) {
        setChart(savedChart);
        setLoadingChart(false);
        if (!session) {
          setDishes([]);
          return;
        }
      } else {
        setChart(null);
        if (!session) {
          setLoadingChart(false);
          setDishes([]);
          return;
        }
      }

      if (!session) return;
      const { data: dishRows, error: dishesError } = await supabase.rpc("get_dishes");
      if (dishesError) throw dishesError;
      setDishes(dishRows);

      if (!savedChart) {
        const meals = generateWeeklyMeals({
          weekStart: WEEK_START,
          generation: 1,
          breakfastDishes: dishRows.filter((dish) => dish.meal_list === "breakfast"),
          vegDishes: dishRows.filter((dish) => dish.meal_list === "lunch_dinner"),
        });
        const { error: createError } = await supabase.rpc("save_current_week_chart", {
          p_generation: 1,
          p_meals: meals,
        });
        if (createError) throw createError;
        setChart({ week_start: WEEK_START, generation: 1, meals });
      }
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoadingChart(false);
    }
  }, [authReady, session]);

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  useEffect(() => {
    if (!loginOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setLoginOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [loginOpen]);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!householdEmail) {
      setError("Set VITE_AUTH_EMAIL in your local .env file before signing in.");
      return;
    }
    setBusy(true);
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: householdEmail,
        password,
      });
      if (loginError) throw loginError;
      setLoginOpen(false);
    } catch (loginError) {
      setError(getErrorMessage(loginError));
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function handleLogout() {
    setError("");
    setNotice("");
    const { error: logoutError } = await supabase.auth.signOut();
    if (logoutError) setError(getErrorMessage(logoutError));
  }

  async function handleGenerate() {
    if (!chart || !window.confirm("Replace this week’s chart with a new one?")) return;
    setError("");
    setNotice("");
    setSavingChart(true);
    try {
      const generation = chart.generation + 1;
      const meals = generateWeeklyMeals({
        weekStart: WEEK_START,
        generation,
        breakfastDishes,
        vegDishes,
      });
      const { error: updateError } = await supabase.rpc("save_current_week_chart", {
        p_generation: generation,
        p_meals: meals,
      });
      if (updateError) throw updateError;
      setChart({ ...chart, generation, meals });
      setNotice(`New chart saved (generation ${generation}).`);
    } catch (generateError) {
      setError(getErrorMessage(generateError));
    } finally {
      setSavingChart(false);
    }
  }

  async function handleAddDish(event) {
    event.preventDefault();
    const name = dishName.trim();
    if (!name) {
      setError("Enter a dish name.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: insertError } = await supabase.rpc("add_dish", {
        p_name: name,
        p_meal_list: dishList,
      });
      if (insertError?.code === "23505") {
        throw new Error("That dish is already in this list.");
      }
      if (insertError) throw insertError;
      const addedDish = { name, meal_list: dishList };
      setDishes((current) => [...current, addedDish].sort((a, b) => a.name.localeCompare(b.name)));
      setDishName("");
      setNotice(`${addedDish.name} added to the ${dishList === "breakfast" ? "breakfast" : "lunch and dinner"} list.`);
    } catch (insertError) {
      setError(getErrorMessage(insertError));
    } finally {
      setBusy(false);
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

  const missingConfiguration = !supabase;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Weeknight Table home">
          <span className="brand-mark" aria-hidden="true">W</span>
          <span>weeknight<span className="brand-light">table</span></span>
        </a>
        <button
          className="theme-toggle"
          type="button"
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          aria-pressed={darkMode}
          onClick={() => setDarkMode((current) => !current)}
        >
          <span aria-hidden="true">{darkMode ? "☼" : "☾"}</span>
        </button>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR WEEK, SORTED</p>
          <h1>A little less<br /><em>what’s for dinner?</em></h1>
          <p className="hero-subtitle">A home-cooked week, planned with a little help.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun-disc" />
          <div className="bowl bowl-back" />
          <div className="bowl bowl-front" />
          <span className="art-leaf leaf-one">✳</span>
          <span className="art-leaf leaf-two">✳</span>
          <span className="art-dot dot-one" />
          <span className="art-dot dot-two" />
        </div>
      </section>

      <section className="week-heading" aria-labelledby="week-title">
        <div>
          <p className="eyebrow">THE FAMILY MEAL PLAN</p>
          <h2 id="week-title"><span>{formatWeekRange(WEEK_START)}</span></h2>
        </div>
      </section>

      {missingConfiguration ? (
        <section className="empty-state setup-state">
          <span className="empty-icon" aria-hidden="true">✳</span>
          <h3>Connect your Supabase project</h3>
          <p>Add the project URL, publishable key, and private household email to <code>.env</code>, then restart the dev server.</p>
          <p className="helper-text">See the setup instructions in README.md.</p>
        </section>
      ) : loadingChart || !authReady ? (
        <section className="empty-state" aria-live="polite">
          <span className="loading-mark" aria-hidden="true" />
          <p>Setting the table…</p>
        </section>
      ) : chart ? (
        <>
          {session && (
            <section className="owner-tools" aria-label="Meal plan controls">
              <button
                className="primary-button"
                type="button"
                onClick={handleGenerate}
                disabled={savingChart}
              >
                {savingChart ? "Saving…" : "↻  Generate new chart"}
              </button>
              <form className="add-dish-form" onSubmit={handleAddDish}>
                <label className="sr-only" htmlFor="dish-name">Dish name</label>
                <input
                  id="dish-name"
                  value={dishName}
                  onChange={(event) => setDishName(event.target.value)}
                  placeholder="Add a dish…"
                  maxLength={100}
                />
                <label className="sr-only" htmlFor="dish-list">Dish list</label>
                <select
                  id="dish-list"
                  value={dishList}
                  onChange={(event) => setDishList(event.target.value)}
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch_dinner">Lunch &amp; dinner</option>
                </select>
                <button className="add-button" type="submit" disabled={busy}>Add <span aria-hidden="true">+</span></button>
              </form>
            </section>
          )}

          <section
            className="meal-grid"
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
                      const isFixed =
                        (day === "sunday" && meal !== "dinner") ||
                        (meal === "dinner" && ["wednesday", "friday", "sunday"].includes(day));
                      const mealName = chart.meals?.[day]?.[meal] ?? "Not set";
                      return (
                        <div className="meal-row" key={meal}>
                          <span className="meal-icon" aria-hidden="true">
                            {meal === "breakfast" ? "☼" : meal === "lunch" ? "◒" : "☾"}
                          </span>
                          <div className="meal-copy">
                            <span className="meal-label">{label}</span>
                            <span className={`meal-name${isFixed ? " fixed-name" : ""}`}>{mealName}</span>
                          </div>
                          {isFixed && <span className="fixed-indicator" title="Fixed meal">•</span>}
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
            <span className="mobile-day-label" aria-live="polite">
              {DAY_LABELS[DAYS[mobileDayIndex]]}
            </span>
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
      ) : (
        <section className="empty-state">
          <span className="empty-icon" aria-hidden="true">✳</span>
          <h3>This week’s chart is waiting</h3>
          <p>Sign in as the household account once to create the first chart. It will then be available here for everyone.</p>
        </section>
      )}

      {session && !chart && !loadingChart && !error && (
        <p className="helper-text init-note">Creating the first chart from your saved dish lists…</p>
      )}

      {error && !loginOpen && <div className="feedback feedback-error" role="alert">{error}</div>}
      {notice && <div className="feedback feedback-success" role="status">{notice}</div>}

      {loginOpen && !session && !missingConfiguration && (
        <div
          className="login-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setLoginOpen(false);
          }}
        >
          <section
            className="login-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="login-title"
          >
            <button
              className="modal-close"
              type="button"
              aria-label="Close household login"
              onClick={() => setLoginOpen(false)}
            >
              ×
            </button>
            <p className="eyebrow">JUST FOR THE HOUSEHOLD</p>
            <h2 id="login-title">Household login</h2>
            <p className="login-description">Sign in to manage this week’s meals.</p>
            {error && <div className="feedback feedback-error" role="alert">{error}</div>}
            <form className="login-form" onSubmit={handleLogin}>
              <label className="sr-only" htmlFor="household-password">Password</label>
              <input
                id="household-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Household password"
                required
              />
              <button className="primary-button" type="submit" disabled={busy || !authReady}>
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
          </section>
        </div>
      )}

      <footer className="site-footer">
        <span>MADE FOR THE TABLE, EVERY DAY.</span>
        <span>WEEKNIGHT TABLE <span aria-hidden="true">✳</span></span>
        {session ? (
          <button className="footer-auth-button" type="button" onClick={handleLogout}>
            Log out <span aria-hidden="true">↗</span>
          </button>
        ) : (
          <button
            className="footer-auth-button"
            type="button"
            onClick={() => {
              setError("");
              setLoginOpen(true);
            }}
          >
            Household login <span aria-hidden="true">↗</span>
          </button>
        )}
      </footer>
    </main>
  );
}
