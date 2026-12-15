-- Checklist, intervalo das contas e repetição de compromissos.
-- Rode no SQL Editor do Supabase (role postgres) antes de publicar a API nova.

alter table public.appointments
  add column if not exists checklist jsonb not null default '[]'::jsonb;

alter table public.kanban_cards
  add column if not exists checklist jsonb not null default '[]'::jsonb;

alter table public.financial_recurrences
  add column if not exists interval text not null default 'monthly';

alter table public.financial_recurrences
  drop constraint if exists finance_interval_chk;

alter table public.financial_recurrences
  add constraint finance_interval_chk
  check (interval in ('weekly', 'biweekly', 'monthly'));

alter table public.financial_recurrences
  add column if not exists anchor_date date;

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
  add column if not exists recurrence_id uuid;

alter table public.appointments
  drop constraint if exists appointment_recurrence_fk;

alter table public.appointments
  add constraint appointment_recurrence_fk
  foreign key (recurrence_id) references public.appointment_recurrences (id) on delete set null;

create unique index if not exists appointment_recurrence_date_idx
  on public.appointments (recurrence_id, date)
  where recurrence_id is not null;

alter table public.appointment_recurrences enable row level security;

drop policy if exists appointment_recurrences_own on public.appointment_recurrences;
create policy appointment_recurrences_own on public.appointment_recurrences
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.appointment_recurrences to authenticated;
