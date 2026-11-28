-- =============================================================================
-- 30 · Anti-doublon de commande (clé d'idempotence)
-- =============================================================================
-- Rejouable. Un double clic, ou un nouvel essai après une connexion lente
-- (réponse perdue alors que la commande était enregistrée), ne doit créer
-- qu'UNE commande et ne réserver le stock qu'une fois.
--
--   Le site tire une clé (uuid) par tentative de commande et la renvoie à
--   chaque nouvel essai. place_order_once(clé, …) :
--     1. verrouille la paire (compte, clé) : deux envois simultanés passent
--        l'un après l'autre ;
--     2. si une commande de CE compte porte déjà cette clé : la renvoie,
--        sans rien créer ni toucher au stock (replayed = true) ;
--     3. sinon appelle place_order (inchangée : prix, stock, limites) et la
--        clé est posée sur la commande dès son insertion.
--   Index unique (compte, clé) : garde-fou en dernier recours.
-- place_order reste appelable comme avant (une version précédente du site,
-- après un retour arrière, continue de fonctionner).

alter table public.orders add column if not exists idempotency_key uuid;

create unique index if not exists orders_idempotency_idx
  on public.orders (user_id, idempotency_key)
  where idempotency_key is not null;

-- Clé posée à l'insertion, lue dans un réglage de la transaction (posé par place_order_once
-- seulement : un client ne peut pas appeler set_config par l'API).
create or replace function public.orders_set_idempotency_key()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_key text := nullif(current_setting('app.order_key', true), '');
begin
  new.idempotency_key := case when v_key ~ '^[0-9a-f-]{36}$' then v_key::uuid end;
  return new;
end;
$$;

revoke all on function public.orders_set_idempotency_key() from public, anon, authenticated;

drop trigger if exists orders_idempotency_key on public.orders;
create trigger orders_idempotency_key
  before insert on public.orders
  for each row execute function public.orders_set_idempotency_key();

create or replace function public.place_order_once(p_key uuid, p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric, replayed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_number text;
  v_total numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'invalid_idempotency_key';
  end if;

  -- Même compte, même clé : un seul passage à la fois (jusqu'à la fin de la transaction)
  perform pg_advisory_xact_lock(hashtext('order_once:' || v_uid::text || ':' || p_key::text));

  select o.id, o.number, o.total into v_id, v_number, v_total
  from public.orders o
  where o.user_id = v_uid and o.idempotency_key = p_key;
  if found then
    return query select v_id, v_number, v_total, true;
    return;
  end if;

  perform set_config('app.order_key', p_key::text, true);
  select r.order_id, r.order_number, r.order_total into v_id, v_number, v_total
  from public.place_order(p_customer, p_items, p_delivery, p_payment) r;
  perform set_config('app.order_key', '', true);

  return query select v_id, v_number, v_total, false;
end;
$$;

revoke all on function public.place_order_once(uuid, jsonb, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.place_order_once(uuid, jsonb, jsonb, text, text) to authenticated;
