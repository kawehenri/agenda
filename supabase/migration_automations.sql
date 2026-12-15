-- Liga compromisso e financeiro, e guarda contas que se repetem.
-- Rode no SQL Editor do Supabase (role postgres) antes de publicar a API nova.

alter table public.financial_transactions
  add column if not exists appointment_id uuid references public.appointments (id) on delete set null;

alter table public.financial_transactions
  add column if not exists recurrence_id uuid;

create unique index if not exists finance_one_appointment_idx
  on public.financial_transactions (appointment_id)
  where appointment_id is not null;

create table if not exists public.financial_recurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('receita', 'despesa')),
  description text not null,
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'Outro',
  day_of_month integer not null check (day_of_month between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.financial_transactions
  drop constraint if exists finance_recurrence_fk;

alter table public.financial_transactions
  add constraint finance_recurrence_fk
  foreign key (recurrence_id) references public.financial_recurrences (id) on delete set null;

create unique index if not exists finance_recurrence_due_idx
  on public.financial_transactions (recurrence_id, due_date)
  where recurrence_id is not null;

create index if not exists finance_recurrence_user_idx
  on public.financial_recurrences (user_id, active);

alter table public.financial_recurrences enable row level security;

drop policy if exists recurrences_own on public.financial_recurrences;
create policy recurrences_own on public.financial_recurrences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.financial_recurrences to authenticated;
