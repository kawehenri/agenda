-- Agenda: tabelas, índices e RLS.
-- Rode este arquivo no SQL Editor do Supabase (role postgres).

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  date date not null,
  start_time text,
  end_time text,
  description text not null default '',
  category text not null default 'Pessoal',
  status text not null default 'pendente',
  completed boolean not null default false,
  checklist jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists appointments_user_date_idx
  on public.appointments (user_id, date);

create index if not exists appointments_user_status_date_idx
  on public.appointments (user_id, status, date);

create table if not exists public.appointment_recurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  start_time text,
  end_time text,
  description text not null default '',
  category text not null default 'Pessoal',
  interval text not null check (interval in ('weekly', 'biweekly', 'monthly')),
  anchor_date date not null,
  checklist jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists appointment_recurrence_user_idx
  on public.appointment_recurrences (user_id, active);

alter table public.appointments
  add column if not exists recurrence_id uuid references public.appointment_recurrences (id) on delete set null;

create unique index if not exists appointment_recurrence_date_idx
  on public.appointments (recurrence_id, date)
  where recurrence_id is not null;

create table if not exists public.kanban_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  column_name text not null default 'a_fazer',
  position integer not null default 0,
  due_date date,
  appointment_id uuid references public.appointments (id) on delete set null,
  checklist jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists kanban_user_column_pos_idx
  on public.kanban_cards (user_id, column_name, position);

create index if not exists kanban_user_due_idx
  on public.kanban_cards (user_id, due_date);

create table if not exists public.financial_recurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('receita', 'despesa')),
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'Outro',
  day_of_month integer not null check (day_of_month between 1 and 31),
  interval text not null default 'monthly' check (interval in ('weekly', 'biweekly', 'monthly')),
  anchor_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('receita', 'despesa')),
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  due_date date not null,
  paid_date date,
  category text not null default 'Outro',
  status text not null default 'pendente' check (status in ('pendente', 'quitado')),
  appointment_id uuid references public.appointments (id) on delete set null,
  recurrence_id uuid references public.financial_recurrences (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists finance_one_appointment_idx
  on public.financial_transactions (appointment_id)
  where appointment_id is not null;

create unique index if not exists finance_recurrence_due_idx
  on public.financial_transactions (recurrence_id, due_date)
  where recurrence_id is not null;

create index if not exists finance_recurrence_user_idx
  on public.financial_recurrences (user_id, active);

create index if not exists finance_user_due_idx
  on public.financial_transactions (user_id, due_date);

alter table public.profiles enable row level security;
alter table public.appointments enable row level security;
alter table public.kanban_cards enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.financial_recurrences enable row level security;
alter table public.appointment_recurrences enable row level security;

drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles
  for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists appointments_own on public.appointments;
create policy appointments_own on public.appointments
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists kanban_own on public.kanban_cards;
create policy kanban_own on public.kanban_cards
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists finance_own on public.financial_transactions;
create policy finance_own on public.financial_transactions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists recurrences_own on public.financial_recurrences;
create policy recurrences_own on public.financial_recurrences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists appointment_recurrences_own on public.appointment_recurrences;
create policy appointment_recurrences_own on public.appointment_recurrences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.kanban_cards to authenticated;
grant select, insert, update, delete on public.financial_transactions to authenticated;
grant select, insert, update, delete on public.financial_recurrences to authenticated;
grant select, insert, update, delete on public.appointment_recurrences to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
