-- Permite ajustes negativos solo en filas de saldo (is_opening)
alter table public.expenses drop constraint expenses_amount_check;
alter table public.expenses add constraint expenses_amount_check
  check (amount > 0 or (is_opening and amount <> 0));
