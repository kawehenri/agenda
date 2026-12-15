-- Índice para achar compromissos por pessoa, status e data (atraso).
-- Não repete os índices que já existem em user_id + data / coluna / vencimento.

create index if not exists appointments_user_status_date_idx
  on public.appointments (user_id, status, date);
