import React, { useCallback, useEffect, useState } from "react";
import AppHeader from "./components/AppHeader.jsx";
import LoginDialog from "./components/LoginDialog.jsx";
import DishCatalogPage from "./pages/DishCatalogPage.jsx";
import IngredientsPage from "./pages/IngredientsPage.jsx";
import RecipeCatalogPage from "./pages/RecipeCatalogPage.jsx";
import WeeklyPlanPage from "./pages/WeeklyPlanPage.jsx";
import { generateWeeklyMeals, getCurrentWeekStart } from "./lib/generator.js";
import { isNonVegetarianDish, normalizeName } from "./lib/names.js";
import { householdEmail, supabase } from "./lib/supabase.js";

const THEME_STORAGE_KEY = "weeknight-table-theme";
const WEEK_START = getCurrentWeekStart();

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function updateChartDishNames(currentChart, currentDishes, nextDishes) {
  if (!currentChart) return currentChart;
  const renamedDishes = new Map();
  for (const currentDish of currentDishes) {
    const nextDish = nextDishes.find((dish) => dish.id === currentDish.id);
    if (nextDish && currentDish.name !== nextDish.name) {
      renamedDishes.set(normalizeName(currentDish.name), nextDish.name);
      if (normalizeName(currentDish.name) === "chicken") {
        renamedDishes.set("chicken / non-veg", nextDish.name);
      }
    }
  }
  if (!renamedDishes.size) return currentChart;
  const meals = Object.fromEntries(
    Object.entries(currentChart.meals).map(([day, dayMeals]) => [
      day,
      Object.fromEntries(Object.entries(dayMeals).map(([meal, name]) => [
        meal,
        typeof name === "string" ? renamedDishes.get(normalizeName(name)) ?? name : name,
      ])),
    ]),
  );
  return { ...currentChart, meals };
}

function Hero() {
  return (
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
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [chart, setChart] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [weekIngredients, setWeekIngredients] = useState([]);
  const [focusDishIds, setFocusDishIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [activePage, setActivePage] = useState("chart");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [darkMode, setDarkMode] = useState(() => {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return savedTheme === null
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : savedTheme === "dark";
  });

  useEffect(() => {
    const theme = darkMode ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [darkMode]);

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

  const userId = session?.user?.id ?? null;

  const loadDashboard = useCallback(async () => {
    if (!supabase || !authReady) return;
    setLoading(true);
    setError("");
    try {
      const { data: chartRows, error: chartError } = await supabase.rpc(
        "get_current_week_chart",
      );
      if (chartError) throw chartError;
      const savedChart = chartRows?.[0] ?? null;
      setChart(savedChart);

      if (!userId) {
        setDishes([]);
        setIngredients([]);
        setRecipes([]);
        const { data: ingredientRows, error: ingredientsError } = await supabase.rpc(
          "get_current_week_ingredients",
        );
        if (ingredientsError) throw ingredientsError;
        setWeekIngredients(ingredientRows ?? []);
        return;
      }

      const [
        { data: dishRows, error: dishesError },
        { data: ingredientRows, error: ingredientsError },
        { data: recipeRows, error: recipesError },
      ] = await Promise.all([
        supabase.rpc("get_dishes"),
        supabase.rpc("get_ingredients"),
        supabase.rpc("get_recipes"),
      ]);
      if (dishesError) throw dishesError;
      if (ingredientsError) throw ingredientsError;
      if (recipesError) throw recipesError;
      const savedDishes = dishRows ?? [];
      setDishes(savedDishes);
      setIngredients(ingredientRows ?? []);
      setRecipes(recipeRows ?? []);
      setWeekIngredients([]);

      if (!savedChart) {
        const meals = generateWeeklyMeals({
          weekStart: WEEK_START,
          generation: 1,
          breakfastDishes: savedDishes.filter((dish) => (
            dish.meal_list === "breakfast" && !isNonVegetarianDish(dish)
          )),
          vegDishes: savedDishes.filter((dish) => (
            dish.meal_list === "lunch_dinner" && !isNonVegetarianDish(dish)
          )),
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
      setLoading(false);
    }
  }, [authReady, userId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleLogin(event, password) {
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
      throw loginError;
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setError("");
    setNotice("");
    const { error: logoutError } = await supabase.auth.signOut();
    if (logoutError) setError(getErrorMessage(logoutError));
    setActivePage("chart");
  }

  async function saveChart(meals, successMessage) {
    if (!chart) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc("save_current_week_chart", {
        p_generation: chart.generation,
        p_meals: meals,
      });
      if (saveError) throw saveError;
      setChart({ ...chart, meals });
      setNotice(successMessage);
    } catch (saveError) {
      setError(getErrorMessage(saveError));
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerate() {
    if (!chart || !window.confirm("Replace this week’s chart with a new one?")) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const generation = chart.generation + 1;
      const meals = generateWeeklyMeals({
        weekStart: WEEK_START,
        generation,
        breakfastDishes: dishes.filter((dish) => (
          dish.meal_list === "breakfast" && !isNonVegetarianDish(dish)
        )),
        vegDishes: dishes.filter((dish) => (
          dish.meal_list === "lunch_dinner" && !isNonVegetarianDish(dish)
        )),
      });
      const { error: saveError } = await supabase.rpc("save_current_week_chart", {
        p_generation: generation,
        p_meals: meals,
      });
      if (saveError) throw saveError;
      setChart({ ...chart, generation, meals });
      setNotice(`New chart saved (generation ${generation}).`);
    } catch (generateError) {
      setError(getErrorMessage(generateError));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDishes(nextDishes) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc("save_dishes", {
        p_dishes: nextDishes,
      });
      if (saveError) throw saveError;
      const { data: savedRows, error: loadError } = await supabase.rpc("get_dishes");
      if (loadError) throw loadError;
      const savedDishes = savedRows ?? [];
      const newDishes = nextDishes.filter((dish) => !dish.id);
      const newDishIds = savedDishes
        .filter((dish) => newDishes.some((newDish) => (
          newDish.meal_list === dish.meal_list &&
          normalizeName(newDish.name) === normalizeName(dish.name)
        )))
        .map((dish) => dish.id);
      setChart((currentChart) => updateChartDishNames(currentChart, dishes, savedDishes));
      setDishes(savedDishes);
      if (newDishIds.length) {
        setFocusDishIds(newDishIds);
        setActivePage("recipes");
        setNotice("Dish lists saved. Add ingredients to your new recipes below.");
      } else {
        setNotice("Dish lists saved.");
      }
      return savedDishes;
    } catch (saveError) {
      setError(getErrorMessage(saveError));
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveIngredients(nextIngredients) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc("save_ingredients", {
        p_ingredients: nextIngredients,
      });
      if (saveError) throw saveError;
      const { data: savedRows, error: loadError } = await supabase.rpc("get_ingredients");
      if (loadError) throw loadError;
      const savedIngredients = savedRows ?? [];
      setIngredients(savedIngredients);
      setNotice("Ingredient list saved.");
      return savedIngredients;
    } catch (saveError) {
      setError(getErrorMessage(saveError));
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRecipe(dishId, ingredientIds) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc("save_recipe", {
        p_dish_id: dishId,
        p_ingredient_ids: ingredientIds,
      });
      if (saveError) throw saveError;
      const { data: recipeRows, error: loadError } = await supabase.rpc("get_recipes");
      if (loadError) throw loadError;
      setRecipes(recipeRows ?? []);
      setNotice("Recipe saved.");
    } catch (saveError) {
      setError(getErrorMessage(saveError));
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  const missingConfiguration = !supabase;

  return (
    <main className="app-shell">
      <AppHeader
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((current) => !current)}
      />
      {((error && !loginOpen) || notice) && (
        <div className="app-feedback">
          {error && !loginOpen && <div className="feedback feedback-error" role="alert">{error}</div>}
          {notice && <div className="feedback feedback-success" role="status">{notice}</div>}
        </div>
      )}
      {!session && <Hero />}

      {missingConfiguration ? (
        <section className="empty-state setup-state">
          <span className="empty-icon" aria-hidden="true">✳</span>
          <h3>Connect your Supabase project</h3>
          <p>Add the project URL, publishable key, and private household email to <code>.env</code>, then restart the dev server.</p>
          <p className="helper-text">See the setup instructions in README.md.</p>
        </section>
      ) : !authReady || loading ? (
        <section className="empty-state" aria-live="polite">
          <span className="loading-mark" aria-hidden="true" />
          <p>Setting the table…</p>
        </section>
      ) : (
        <>
          <nav className="page-tabs" aria-label="Main navigation">
            {(session
              ? [
                ["chart", "Chart"],
                ["dishes", "Dishes"],
                ["recipes", "Recipes"],
                ["ingredients", "Ingredients"],
              ]
              : [
                ["chart", "Chart"],
                ["ingredients", "Ingredients"],
              ]).map(([page, label]) => (
                <button
                  className={activePage === page ? "page-tab active" : "page-tab"}
                  key={page}
                  type="button"
                  aria-current={activePage === page ? "page" : undefined}
                  onClick={() => setActivePage(page)}
                >
                  {label}
                </button>
              ))}
          </nav>

          {activePage === "dishes" && session ? (
            <DishCatalogPage
              dishes={dishes}
              busy={busy}
              onSave={handleSaveDishes}
            />
          ) : activePage === "recipes" && session ? (
            <RecipeCatalogPage
              dishes={dishes}
              ingredients={ingredients}
              recipes={recipes}
              focusDishIds={focusDishIds}
              busy={busy}
              onSave={handleSaveRecipe}
            />
          ) : activePage === "ingredients" ? (
            <IngredientsPage
              session={session}
              ingredients={ingredients}
              weekIngredients={weekIngredients}
              busy={busy}
              onSave={handleSaveIngredients}
            />
          ) : (
            <WeeklyPlanPage
              chart={chart}
              dishes={dishes}
              session={session}
              busy={busy}
              loading={loading}
              onGenerate={handleGenerate}
              onSave={saveChart}
              onOpenLogin={() => {
                setError("");
                setLoginOpen(true);
              }}
            />
          )}
        </>
      )}

      {loginOpen && !session && !missingConfiguration && (
        <LoginDialog
          busy={busy}
          error={error}
          onClose={() => setLoginOpen(false)}
          onLogin={handleLogin}
        />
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
