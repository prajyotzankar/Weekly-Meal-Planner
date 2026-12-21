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
  normalized_name text generated always as (lower(btrim(name))) stored,
  created_at timestamptz not null default now(),
  unique (meal_list, normalized_name)
);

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

revoke all on table public.weekly_charts from public, anon, authenticated;
revoke all on table public.dishes from public, anon, authenticated;
grant select on table public.weekly_charts to anon, authenticated;
grant insert, update on table public.weekly_charts to authenticated;
grant select, insert on table public.dishes to authenticated;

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

drop policy if exists "Household can add dishes" on public.dishes;
create policy "Household can add dishes"
on public.dishes
for insert
to authenticated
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
  ('Poha', 'breakfast'),
  ('Dosa', 'breakfast'),
  ('Sheera', 'breakfast'),
  ('Puri Bhaji', 'breakfast'),
  ('Bread Omelette', 'breakfast'),
  ('Chai Chapati', 'breakfast'),
  ('Medu Vada', 'breakfast'),
  ('Paratha', 'breakfast')
on conflict (meal_list, normalized_name) do nothing;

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
  name text,
  meal_list text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select dish.name, dish.meal_list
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
