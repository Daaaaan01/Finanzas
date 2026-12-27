alter table public.people add column adjustment numeric(12,2) not null default 0;

create or replace view public.v_person_receivable with (security_invoker = true) as
select p.id as person_id, p.user_id, p.name,
  coalesce((select sum(amount) from public.expenses e where e.person_id = p.id), 0)
  - coalesce((select sum(amount) from public.reimbursements r where r.person_id = p.id), 0)
  - coalesce((select sum(amount) from public.card_payments c where c.person_id = p.id and c.account_id is null), 0)
  + p.adjustment as owes_me
from public.people p
where not p.is_self;
