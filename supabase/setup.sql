-- Create the single household account in Supabase Auth first, then replace
-- HOUSEHOLD_AUTH_USER_ID below with that account's UUID before running this file.

create extension if not exists pgcrypto;

create or replace function public.is_household_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) = 'HOUSEHOLD_AUTH_USER_ID'::uuid;
$$;

revoke all on function public.is_household_user() from public;
grant execute on function public.is_household_user() to authenticated;

create table if not exists public.weekly_charts (
  id uuid primary key default gen_random_uuid(),
  week_start date not null unique,
  generation integer not null check (generation > 0),
  meals jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dishes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  meal_list text not null check (meal_list in ('breakfast', 'lunch_dinner')),
  is_non_vegetarian boolean not null default false,
  normalized_name text generated always as (lower(btrim(name))) stored,
  created_at timestamptz not null default now(),
  unique (meal_list, normalized_name)
);

alter table public.dishes
add column if not exists is_non_vegetarian boolean not null default false;

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  normalized_name text generated always as (lower(btrim(name))) stored unique,
  created_at timestamptz not null default now()
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  dish_id uuid not null references public.dishes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (dish_id, ingredient_id)
);

create index if not exists recipes_ingredient_id_idx
on public.recipes (ingredient_id);

create or replace function public.set_catalog_name_title_case()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := initcap(regexp_replace(btrim(new.name), '[[:space:]]+', ' ', 'g'));
  return new;
end;
$$;

revoke all on function public.set_catalog_name_title_case() from public;

drop trigger if exists set_dish_name_title_case on public.dishes;
create trigger set_dish_name_title_case
before insert or update of name on public.dishes
for each row execute function public.set_catalog_name_title_case();

drop trigger if exists set_ingredient_name_title_case on public.ingredients;
create trigger set_ingredient_name_title_case
before insert or update of name on public.ingredients
for each row execute function public.set_catalog_name_title_case();

create or replace function public.mark_chicken_as_non_vegetarian()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if lower(btrim(new.name)) = 'chicken' then
    new.is_non_vegetarian := true;
  elsif tg_op = 'UPDATE' and old.is_non_vegetarian then
    new.is_non_vegetarian := true;
  end if;
  return new;
end;
$$;

revoke all on function public.mark_chicken_as_non_vegetarian() from public;
drop trigger if exists mark_chicken_as_non_vegetarian on public.dishes;
create trigger mark_chicken_as_non_vegetarian
before insert or update of name, is_non_vegetarian on public.dishes
for each row execute function public.mark_chicken_as_non_vegetarian();

create or replace function public.rename_dish_in_weekly_charts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.name <> new.name then
    update public.weekly_charts as chart
    set meals = (
      select jsonb_object_agg(
        day_entry.day_name,
        (
          select jsonb_object_agg(
            meal_entry.meal_name,
            case
              when jsonb_typeof(meal_entry.meal_value) = 'string'
                and (
                  lower(btrim(meal_entry.meal_value #>> '{}')) = lower(btrim(old.name))
                  or (
                    lower(btrim(old.name)) = 'chicken'
                    and lower(btrim(meal_entry.meal_value #>> '{}')) = 'chicken / non-veg'
                  )
                )
              then to_jsonb(new.name)
              else meal_entry.meal_value
            end
          )
          from jsonb_each(day_entry.day_meals) as meal_entry(meal_name, meal_value)
        )
      )
      from jsonb_each(chart.meals) as day_entry(day_name, day_meals)
    )
    where exists (
      select 1
      from jsonb_each(chart.meals) as day_entry(day_name, day_meals)
      cross join jsonb_each_text(day_entry.day_meals) as meal_entry(meal_name, dish_value)
      where lower(btrim(meal_entry.dish_value)) = lower(btrim(old.name))
        or (
          lower(btrim(old.name)) = 'chicken'
          and lower(btrim(meal_entry.dish_value)) = 'chicken / non-veg'
        )
    );
  end if;
  return new;
end;
$$;

revoke all on function public.rename_dish_in_weekly_charts() from public;
drop trigger if exists rename_dish_in_weekly_charts on public.dishes;
create trigger rename_dish_in_weekly_charts
after update of name on public.dishes
for each row execute function public.rename_dish_in_weekly_charts();

create or replace function public.enforce_recipe_ingredient_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_count integer;
begin
  perform 1
  from public.dishes as dish
  where dish.id = new.dish_id
  for update;
  if not found then
    raise exception 'Dish does not exist';
  end if;

  select count(*)
  into existing_count
  from public.recipes as recipe
  where recipe.dish_id = new.dish_id;
  if existing_count >= 10 then
    raise exception 'A recipe can contain at most 10 ingredients';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_recipe_ingredient_limit() from public;
drop trigger if exists enforce_recipe_ingredient_limit on public.recipes;
create trigger enforce_recipe_ingredient_limit
before insert on public.recipes
for each row execute function public.enforce_recipe_ingredient_limit();

update public.ingredients
set name = initcap(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))
where name <> initcap(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'));
update public.dishes
set name = initcap(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))
where name <> initcap(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'));
update public.dishes
set is_non_vegetarian = true
where normalized_name = 'chicken' and not is_non_vegetarian;

create or replace function public.set_weekly_chart_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_weekly_chart_updated_at on public.weekly_charts;
create trigger set_weekly_chart_updated_at
before update on public.weekly_charts
for each row execute function public.set_weekly_chart_updated_at();

alter table public.weekly_charts enable row level security;
alter table public.dishes enable row level security;
alter table public.ingredients enable row level security;
alter table public.recipes enable row level security;

revoke all on table public.weekly_charts from public, anon, authenticated;
revoke all on table public.dishes from public, anon, authenticated;
revoke all on table public.ingredients from public, anon, authenticated;
revoke all on table public.recipes from public, anon, authenticated;
grant select on table public.weekly_charts to anon, authenticated;
grant insert, update on table public.weekly_charts to authenticated;
grant select, insert, update on table public.dishes to authenticated;
grant delete on table public.dishes to authenticated;
grant select, insert, update on table public.ingredients to authenticated;
grant delete on table public.ingredients to authenticated;
grant select, insert, delete on table public.recipes to authenticated;

drop policy if exists "Public can read current week chart" on public.weekly_charts;
create policy "Public can read current week chart"
on public.weekly_charts
for select
to anon
using (
  week_start = date_trunc('week', timezone('utc', now()))::date
);

drop policy if exists "Household can read weekly charts" on public.weekly_charts;
create policy "Household can read weekly charts"
on public.weekly_charts
for select
to authenticated
using (public.is_household_user());

drop policy if exists "Household can create weekly charts" on public.weekly_charts;
create policy "Household can create weekly charts"
on public.weekly_charts
for insert
to authenticated
with check (public.is_household_user());

drop policy if exists "Household can update weekly charts" on public.weekly_charts;
create policy "Household can update weekly charts"
on public.weekly_charts
for update
to authenticated
using (public.is_household_user())
with check (public.is_household_user());

drop policy if exists "Household can read dishes" on public.dishes;
create policy "Household can read dishes"
on public.dishes
for select
to authenticated
using (public.is_household_user());

drop policy if exists "Household can update dishes" on public.dishes;
create policy "Household can update dishes"
on public.dishes
for update
to authenticated
using (public.is_household_user())
with check (public.is_household_user());

drop policy if exists "Household can add dishes" on public.dishes;
create policy "Household can add dishes"
on public.dishes
for insert
to authenticated
with check (public.is_household_user());

drop policy if exists "Household can delete dishes" on public.dishes;
create policy "Household can delete dishes"
on public.dishes
for delete
to authenticated
using (public.is_household_user());

drop policy if exists "Household can manage ingredients" on public.ingredients;
create policy "Household can manage ingredients"
on public.ingredients
for all
to authenticated
using (public.is_household_user())
with check (public.is_household_user());

drop policy if exists "Household can manage recipes" on public.recipes;
create policy "Household can manage recipes"
on public.recipes
for all
to authenticated
using (public.is_household_user())
with check (public.is_household_user());

insert into public.dishes (name, meal_list)
values
  ('Dal Dry', 'lunch_dinner'),
  ('Ghevda Dal', 'lunch_dinner'),
  ('Paneer Gravy', 'lunch_dinner'),
  ('Chole', 'lunch_dinner'),
  ('Rajma', 'lunch_dinner'),
  ('Usal / Misal', 'lunch_dinner'),
  ('Chawli Curry', 'lunch_dinner'),
  ('Kala Chana Masala', 'lunch_dinner'),
  ('White Peas Curry', 'lunch_dinner'),
  ('Mixed Vegetable Gravy', 'lunch_dinner'),
  ('Dum Aloo', 'lunch_dinner'),
  ('Bharli Vangi', 'lunch_dinner'),
  ('Sev Bhaji', 'lunch_dinner'),
  ('Gatte Ki Sabzi', 'lunch_dinner'),
  ('Bhindi Masala', 'lunch_dinner'),
  ('Baingan Bharta', 'lunch_dinner'),
  ('Soya Chunk Curry', 'lunch_dinner'),
  ('Veg Kofta Curry', 'lunch_dinner'),
  ('Kadhi Pakora', 'lunch_dinner'),
  ('Drumstick Curry', 'lunch_dinner'),
  ('Bhindi Fry', 'lunch_dinner'),
  ('Bharli Bhendi', 'lunch_dinner'),
  ('Batata Bhaji', 'lunch_dinner'),
  ('Beans Poriyal', 'lunch_dinner'),
  ('Gavar Bhaji', 'lunch_dinner'),
  ('Cabbage Bhaji', 'lunch_dinner'),
  ('Flower Batata', 'lunch_dinner'),
  ('Methi Bhaji', 'lunch_dinner'),
  ('Chawli Bhaji', 'lunch_dinner'),
  ('Aloo Methi', 'lunch_dinner'),
  ('Aloo Gobi', 'lunch_dinner'),
  ('Aloo Matar', 'lunch_dinner'),
  ('Kothimbir Vadi', 'lunch_dinner'),
  ('Alu Wadi', 'lunch_dinner'),
  ('Sambar', 'lunch_dinner'),
  ('Matar Curry', 'lunch_dinner'),
  ('Chicken', 'lunch_dinner'),
  ('Poha', 'breakfast'),
  ('Dosa', 'breakfast'),
  ('Sheera', 'breakfast'),
  ('Puri Bhaji', 'breakfast'),
  ('Bread Omelette', 'breakfast'),
  ('Chai Chapati', 'breakfast'),
  ('Medu Vada', 'breakfast'),
  ('Paratha', 'breakfast')
on conflict (meal_list, normalized_name) do nothing;

insert into public.ingredients (name)
values
  ('Chicken'),
  ('Chicken Masala'),
  ('Biryani Rice'),
  ('Biryani Masala'),
  ('Chicken 65 Masala'),
  ('Onion'),
  ('Tomatoes'),
  ('Potatoes'),
  ('Cabbage'),
  ('Cauliflower'),
  ('Matar'),
  ('Mirchi'),
  ('Adrak Lasun Paste'),
  ('Bread'),
  ('Eggs'),
  ('Bhindi'),
  ('Drumstick'),
  ('Baingan'),
  ('Chole'),
  ('Chole Masala'),
  ('Tur Dal'),
  ('Moong Dal'),
  ('Urad Dal'),
  ('Ration Rice'),
  ('Coconut'),
  ('Soya Chunks'),
  ('Methi'),
  ('Harbara Dal'),
  ('Besan'),
  ('Dahi'),
  ('Harbara'),
  ('Channa Masala'),
  ('Dhaniya'),
  ('Carrots'),
  ('Paneer'),
  ('Sambar Masala'),
  ('Matki'),
  ('Ghevda Dal'),
  ('Rajma')
on conflict (normalized_name) do nothing;

-- The starter's "Dal Fry" recipe maps to the existing canonical "Dal Dry" dish.
insert into public.recipes (dish_id, ingredient_id)
select dish.id, ingredient.id
from (
  values
    ('Aloo Gobi', 'Potatoes'),
    ('Aloo Gobi', 'Cabbage'),
    ('Aloo Matar', 'Potatoes'),
    ('Aloo Matar', 'Matar'),
    ('Aloo Methi', 'Potatoes'),
    ('Aloo Methi', 'Methi'),
    ('Baingan Bharta', 'Onion'),
    ('Baingan Bharta', 'Tomatoes'),
    ('Baingan Bharta', 'Baingan'),
    ('Bhindi Masala', 'Bhindi'),
    ('Bhindi Masala', 'Onion'),
    ('Bhindi Masala', 'Tomatoes'),
    ('Chole', 'Chole'),
    ('Chole', 'Chole Masala'),
    ('Dal Dry', 'Tur Dal'),
    ('Dal Dry', 'Harbara Dal'),
    ('Dal Dry', 'Moong Dal'),
    ('Dal Dry', 'Onion'),
    ('Dal Dry', 'Tomatoes'),
    ('Drumstick Curry', 'Harbara Dal'),
    ('Drumstick Curry', 'Drumstick'),
    ('Drumstick Curry', 'Onion'),
    ('Drumstick Curry', 'Tomatoes'),
    ('Dum Aloo', 'Onion'),
    ('Dum Aloo', 'Tomatoes'),
    ('Dum Aloo', 'Potatoes'),
    ('Gatte Ki Sabzi', 'Besan'),
    ('Gatte Ki Sabzi', 'Dahi'),
    ('Ghevda Dal', 'Ghevda Dal'),
    ('Kadhi Pakora', 'Besan'),
    ('Kadhi Pakora', 'Dahi'),
    ('Kadhi Pakora', 'Onion'),
    ('Kala Chana Masala', 'Harbara'),
    ('Kala Chana Masala', 'Channa Masala'),
    ('Kala Chana Masala', 'Onion'),
    ('Kothimbir Vadi', 'Dhaniya'),
    ('Kothimbir Vadi', 'Besan'),
    ('Mixed Vegetable Gravy', 'Cauliflower'),
    ('Mixed Vegetable Gravy', 'Matar'),
    ('Mixed Vegetable Gravy', 'Potatoes'),
    ('Mixed Vegetable Gravy', 'Carrots'),
    ('Paneer Gravy', 'Paneer'),
    ('Paneer Gravy', 'Onion'),
    ('Paneer Gravy', 'Tomatoes'),
    ('Matar Curry', 'Matar'),
    ('Matar Curry', 'Onion'),
    ('Matar Curry', 'Tomatoes'),
    ('Rajma', 'Rajma'),
    ('Rajma', 'Onion'),
    ('Rajma', 'Tomatoes'),
    ('Sambar', 'Sambar Masala'),
    ('Sambar', 'Onion'),
    ('Sambar', 'Tomatoes'),
    ('Soya Chunk Curry', 'Soya Chunks'),
    ('Soya Chunk Curry', 'Onion'),
    ('Soya Chunk Curry', 'Tomatoes'),
    ('Usal / Misal', 'Matki'),
    ('Usal / Misal', 'Onion'),
    ('Usal / Misal', 'Tomatoes'),
    ('Veg Kofta Curry', 'Onion'),
    ('Veg Kofta Curry', 'Tomatoes'),
    ('Veg Kofta Curry', 'Besan'),
    ('Veg Kofta Curry', 'Potatoes'),
    ('Chicken', 'Chicken'),
    ('Chicken', 'Chicken Masala'),
    ('Chicken', 'Biryani Rice'),
    ('Chicken', 'Biryani Masala'),
    ('Chicken', 'Chicken 65 Masala'),
    ('Chicken', 'Onion'),
    ('Chicken', 'Tomatoes')
) as recipe_seed(dish_name, ingredient_name)
join public.dishes as dish
  on dish.normalized_name = lower(btrim(recipe_seed.dish_name))
join public.ingredients as ingredient
  on ingredient.normalized_name = lower(btrim(recipe_seed.ingredient_name))
on conflict (dish_id, ingredient_id) do nothing;

drop function if exists public.get_current_week_chart();
create function public.get_current_week_chart()
returns table (
  generation integer,
  meals jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select chart.generation, chart.meals
  from public.weekly_charts as chart
  where chart.week_start = date_trunc('week', timezone('utc', now()))::date;
$$;

revoke all on function public.get_current_week_chart() from public;
grant execute on function public.get_current_week_chart() to anon, authenticated;

drop function if exists public.get_dishes();
create function public.get_dishes()
returns table (
  id uuid,
  name text,
  meal_list text,
  is_non_vegetarian boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select dish.id, dish.name, dish.meal_list, dish.is_non_vegetarian
  from public.dishes as dish
  order by dish.name;
$$;

revoke all on function public.get_dishes() from public, anon;
grant execute on function public.get_dishes() to authenticated;

create or replace function public.save_current_week_chart(
  p_generation integer,
  p_meals jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.weekly_charts (week_start, generation, meals)
  values (
    date_trunc('week', timezone('utc', now()))::date,
    p_generation,
    p_meals
  )
  on conflict (week_start)
  do update set generation = excluded.generation, meals = excluded.meals;
  return true;
end;
$$;

revoke all on function public.save_current_week_chart(integer, jsonb) from public;
grant execute on function public.save_current_week_chart(integer, jsonb) to authenticated;

create or replace function public.add_dish(
  p_name text,
  p_meal_list text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.dishes (name, meal_list)
  values (btrim(p_name), p_meal_list);
  return true;
end;
$$;

revoke all on function public.add_dish(text, text) from public;
grant execute on function public.add_dish(text, text) to authenticated;

drop function if exists public.get_ingredients();
create function public.get_ingredients()
returns table (
  id uuid,
  name text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select ingredient.id, ingredient.name
  from public.ingredients as ingredient
  order by ingredient.name;
$$;

revoke all on function public.get_ingredients() from public, anon;
grant execute on function public.get_ingredients() to authenticated;

drop function if exists public.get_recipes();
create function public.get_recipes()
returns table (
  dish_id uuid,
  ingredient_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select recipe.dish_id, recipe.ingredient_id
  from public.recipes as recipe
  order by recipe.dish_id, recipe.ingredient_id;
$$;

revoke all on function public.get_recipes() from public, anon;
grant execute on function public.get_recipes() to authenticated;

create or replace function public.get_current_week_ingredients()
returns table (
  id uuid,
  name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with chart_dishes as (
    select distinct
      lower(btrim(meal_entry.dish_name)) as normalized_dish_name,
      lower(btrim(meal_entry.dish_name)) = 'chicken / non-veg' as is_non_vegetarian_slot
    from public.weekly_charts as chart
    cross join lateral jsonb_each(chart.meals) as day_entry(day_name, day_meals)
    cross join lateral jsonb_each_text(day_entry.day_meals) as meal_entry(meal_name, dish_name)
    where chart.week_start = date_trunc('week', timezone('utc', now()))::date
  )
  select distinct ingredient.id, ingredient.name
  from chart_dishes
  join public.dishes as dish
    on (
      chart_dishes.is_non_vegetarian_slot and dish.is_non_vegetarian
    ) or (
      not chart_dishes.is_non_vegetarian_slot
      and dish.normalized_name = chart_dishes.normalized_dish_name
    )
  join public.recipes as recipe on recipe.dish_id = dish.id
  join public.ingredients as ingredient on ingredient.id = recipe.ingredient_id
  order by ingredient.name;
$$;

revoke all on function public.get_current_week_ingredients() from public;
grant execute on function public.get_current_week_ingredients() to anon, authenticated;

create or replace function public.save_ingredients(p_ingredients jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ingredient_item jsonb;
  ingredient_name text;
begin
  if p_ingredients is null or jsonb_typeof(p_ingredients) <> 'array' then
    raise exception 'Ingredient list must be a JSON array';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_ingredients) as entries(item)
    where jsonb_typeof(entries.item) <> 'object'
      or length(btrim(coalesce(entries.item ->> 'name', ''))) not between 1 and 100
  ) then
    raise exception 'Ingredient names must contain between 1 and 100 characters';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_ingredients) as entries(item)
    group by lower(btrim(entries.item ->> 'name'))
    having count(*) > 1
  ) then
    raise exception 'Ingredient names must be unique';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_ingredients) as entries(item)
    where nullif(entries.item ->> 'id', '') is not null
    group by entries.item ->> 'id'
    having count(*) > 1
  ) then
    raise exception 'Ingredient list contains duplicate IDs';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_ingredients) as entries(item)
    where nullif(entries.item ->> 'id', '') is not null
      and not exists (
        select 1 from public.ingredients as ingredient
        where ingredient.id = (entries.item ->> 'id')::uuid
      )
  ) then
    raise exception 'Ingredient list contains an unknown ingredient ID';
  end if;

  if exists (
    select 1
    from public.recipes as recipe
    join public.ingredients as ingredient on ingredient.id = recipe.ingredient_id
    where not exists (
      select 1
      from jsonb_array_elements(p_ingredients) as entries(item)
      where entries.item ->> 'id' = ingredient.id::text
    )
  ) then
    raise exception 'Remove an ingredient from its recipes before deleting it';
  end if;

  delete from public.ingredients as ingredient
  where not exists (
    select 1
    from jsonb_array_elements(p_ingredients) as entries(item)
    where entries.item ->> 'id' = ingredient.id::text
  );

  for ingredient_item in
    select entries.item from jsonb_array_elements(p_ingredients) as entries(item)
  loop
    ingredient_name := initcap(btrim(ingredient_item ->> 'name'));
    if nullif(ingredient_item ->> 'id', '') is null then
      insert into public.ingredients (name) values (ingredient_name);
    else
      update public.ingredients
      set name = ingredient_name
      where id = (ingredient_item ->> 'id')::uuid;
    end if;
  end loop;

  return true;
end;
$$;

revoke all on function public.save_ingredients(jsonb) from public;
grant execute on function public.save_ingredients(jsonb) to authenticated;

create or replace function public.save_recipe(
  p_dish_id uuid,
  p_ingredient_ids uuid[]
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ingredient_count integer;
begin
  if p_dish_id is null then
    raise exception 'A dish is required to save a recipe';
  end if;
  if coalesce(cardinality(p_ingredient_ids), 0) > 10 then
    raise exception 'A recipe can contain at most 10 ingredients';
  end if;

  perform 1 from public.dishes where id = p_dish_id for update;
  if not found then
    raise exception 'Dish does not exist';
  end if;

  select count(distinct ingredient_id)
  into ingredient_count
  from unnest(coalesce(p_ingredient_ids, array[]::uuid[])) as selected(ingredient_id);
  if ingredient_count <> coalesce(cardinality(p_ingredient_ids), 0) then
    raise exception 'A recipe cannot contain duplicate ingredients';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_ingredient_ids, array[]::uuid[])) as selected(ingredient_id)
    where not exists (
      select 1 from public.ingredients as ingredient
      where ingredient.id = selected.ingredient_id
    )
  ) then
    raise exception 'Recipe contains an unknown ingredient';
  end if;

  delete from public.recipes where dish_id = p_dish_id;
  insert into public.recipes (dish_id, ingredient_id)
  select p_dish_id, selected.ingredient_id
  from unnest(coalesce(p_ingredient_ids, array[]::uuid[])) as selected(ingredient_id);
  return true;
end;
$$;

revoke all on function public.save_recipe(uuid, uuid[]) from public;
grant execute on function public.save_recipe(uuid, uuid[]) to authenticated;

drop function if exists public.save_dishes(jsonb);
create or replace function public.save_dishes(p_dishes jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
  dish_item jsonb;
  dish_name text;
  dish_meal_list text;
begin
  if p_dishes is null or jsonb_typeof(p_dishes) <> 'array' then
    raise exception 'Dish list must be a JSON array';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_dishes) as entries(item)
    where jsonb_typeof(entries.item) <> 'object'
      or length(btrim(coalesce(entries.item ->> 'name', ''))) not between 1 and 100
      or coalesce(entries.item ->> 'meal_list', '') not in ('breakfast', 'lunch_dinner')
  ) then
    raise exception 'Dish names or meal lists are invalid';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_dishes) as entries(item)
    group by lower(btrim(entries.item ->> 'name')), entries.item ->> 'meal_list'
    having count(*) > 1
  ) then
    raise exception 'Dish names must be unique within each meal list';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_dishes) as entries(item)
    where nullif(entries.item ->> 'id', '') is not null
    group by entries.item ->> 'id'
    having count(*) > 1
  ) then
    raise exception 'Dish list contains duplicate IDs';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_dishes) as entries(item)
    where nullif(entries.item ->> 'id', '') is not null
      and not exists (
        select 1 from public.dishes as dish
        where dish.id = (entries.item ->> 'id')::uuid
      )
  ) then
    raise exception 'Dish list contains an unknown dish ID';
  end if;

  delete from public.dishes as dish
  where not exists (
    select 1
    from jsonb_array_elements(p_dishes) as entries(item)
    where entries.item ->> 'id' = dish.id::text
  );

  for dish_item in
    select entries.item
    from jsonb_array_elements(p_dishes) as entries(item)
    where nullif(entries.item ->> 'id', '') is not null
  loop
    dish_name := initcap(btrim(dish_item ->> 'name'));
    dish_meal_list := dish_item ->> 'meal_list';
    update public.dishes
    set name = dish_name, meal_list = dish_meal_list
    where id = (dish_item ->> 'id')::uuid;
  end loop;

  for dish_item in
    select entries.item
    from jsonb_array_elements(p_dishes) as entries(item)
    where nullif(entries.item ->> 'id', '') is null
  loop
    insert into public.dishes (name, meal_list)
    values (
      initcap(btrim(dish_item ->> 'name')),
      dish_item ->> 'meal_list'
    );
  end loop;

  return true;
end;
$$;

revoke all on function public.save_dishes(jsonb) from public;
grant execute on function public.save_dishes(jsonb) to authenticated;
