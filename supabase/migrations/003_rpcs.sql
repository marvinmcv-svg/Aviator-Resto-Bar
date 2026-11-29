-- Aviator · 003 RPCs: place_order, track_order, set_order_status, staff admin, report_summary.
-- Errors are raised with a machine code as the message (store_paused, sold_out:<name>, …) that the site maps to Spanish.

create or replace function private.status_rank(s public.order_status) returns int
language sql immutable set search_path = '' as $$
  select case s when 'new' then 0 when 'confirmed' then 1 when 'preparing' then 2 when 'grilling' then 3
    when 'ready' then 4 when 'out_for_delivery' then 5 when 'delivered' then 6 else 99 end
$$;

create or replace function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I/L
  c text; i int;
begin
  loop
    c := 'AV-';
    for i in 1..5 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.orders where code = c);
  end loop;
  return c;
end $$;

create or replace function private.order_result(o public.orders, dup boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true, 'duplicate', dup, 'code', o.code, 'order_no', o.order_no, 'tracking_token', o.tracking_token,
    'subtotal', o.subtotal, 'delivery_fee', o.delivery_fee, 'total', o.total, 'status', o.status,
    'store', s.name, 'store_whatsapp', s.whatsapp,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.item_id, 'name', i.name, 'qty', i.qty, 'unit_price', i.unit_price, 'line_total', i.line_total) order by i.id)
                       from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.stores s where s.id = o.store_id
$$;

-- ---------------------------------------------------------------- place_order
create or replace function public.place_order(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tz constant text := 'America/La_Paz';
  v_ref text := nullif(trim(payload->>'client_ref'), '');
  o public.orders; me public.staff; staff_caller boolean := false;
  v_channel public.order_channel; v_service public.service_type; st public.stores;
  v_phone text; v_name text; v_addr text := nullif(trim(payload->>'address'), ''); v_refer text := nullif(trim(payload->>'reference'), '');
  v_lat double precision; v_lng double precision; v_sched timestamptz;
  v_day date := (now() at time zone tz)::date;
  it jsonb; mi public.menu_items; q int; v_sub numeric(10,2) := 0; lines jsonb := '[]'::jsonb;
  cust public.customers; v_no int; v_fee numeric(10,2) := 0; v_pm public.payment_method;
begin
  -- 1. idempotency
  if v_ref is not null then
    select * into o from public.orders where client_ref = v_ref;
    if found then return private.order_result(o, true); end if;
  end if;

  -- 2. caller
  select * into me from public.staff where user_id = auth.uid() and active;
  staff_caller := found;
  begin
    v_channel := coalesce(nullif(payload->>'channel', ''), 'web')::public.order_channel;
    v_service := coalesce(nullif(payload->>'service', ''), 'pickup')::public.service_type;
    v_pm := nullif(payload->>'payment_method', '')::public.payment_method;
    v_lat := nullif(payload->>'lat', '')::double precision; v_lng := nullif(payload->>'lng', '')::double precision;
  exception when others then raise exception using message = 'invalid_payload';
  end;
  if not staff_caller and v_channel not in ('web', 'avia') then raise exception using message = 'invalid_channel'; end if;

  -- 3. store
  select * into st from public.stores where (id = payload->>'store' or lower(name) = lower(payload->>'store')) and active;
  if not found then raise exception using message = 'unknown_store'; end if;
  if staff_caller and me.role not in ('owner', 'admin') and st.id <> me.store_id then raise exception using message = 'forbidden_store'; end if;
  if st.is_paused and st.paused_until is not null and st.paused_until <= now() then
    update public.stores set is_paused = false, pause_reason = null, paused_until = null where id = st.id returning * into st; -- auto-resume
  end if;
  if not staff_caller then
    if st.is_paused then raise exception using message = 'store_paused'; end if;
    if v_service = 'delivery' and not st.accepts_delivery then raise exception using message = 'delivery_unavailable'; end if;
    if v_service = 'pickup' and not st.accepts_pickup then raise exception using message = 'pickup_unavailable'; end if;
    if v_service = 'dine_in' then raise exception using message = 'dine_in_unavailable'; end if;
  end if;

  -- 4. customer data
  v_phone := public.normalize_phone(payload->>'customer_phone');
  if v_phone is null and (not staff_caller or nullif(payload->>'customer_phone', '') is not null) then raise exception using message = 'invalid_phone'; end if;
  v_name := left(nullif(trim(payload->>'customer_name'), ''), 80);
  if v_name is null then raise exception using message = 'missing_name'; end if;
  if v_service = 'delivery' and v_addr is null and (v_lat is null or v_lng is null) then raise exception using message = 'missing_address'; end if;

  -- 5. schedule: HH:MM today (local) or ISO timestamp
  if nullif(payload->>'scheduled_for', '') is not null then
    begin
      if payload->>'scheduled_for' ~ '^\d{1,2}:\d{2}$' then v_sched := (v_day + (payload->>'scheduled_for')::time) at time zone tz;
      else v_sched := (payload->>'scheduled_for')::timestamptz; end if;
    exception when others then raise exception using message = 'invalid_schedule';
    end;
  end if;

  -- 6. anti-abuse
  if v_phone is not null then
    select * into cust from public.customers where phone = v_phone;
    if found and cust.blocked and not staff_caller then raise exception using message = 'customer_blocked'; end if;
    if not staff_caller and (select count(*) from public.orders where customer_phone = v_phone and created_at > now() - interval '10 minutes' and channel in ('web', 'avia')) >= 5 then
      raise exception using message = 'rate_limited';
    end if;
  end if;

  -- 7. items, priced from menu_items (never from the client)
  if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') = 0 then raise exception using message = 'empty_order'; end if;
  if jsonb_array_length(payload->'items') > 30 then raise exception using message = 'too_many_items'; end if;
  for it in select value from jsonb_array_elements(payload->'items') loop
    select * into mi from public.menu_items where id = it->>'id' and active;
    if not found then raise exception using message = 'unknown_item:' || coalesce(it->>'id', '?'); end if;
    if exists (select 1 from public.store_item_availability a where a.store_id = st.id and a.item_id = mi.id and not a.available) then
      raise exception using message = 'sold_out:' || mi.name;
    end if;
    q := least(50, greatest(1, coalesce(case when it->>'qty' ~ '^\d+$' then (it->>'qty')::int end, 1)));
    v_sub := v_sub + mi.price * q;
    lines := lines || jsonb_build_object('id', mi.id, 'name', mi.name, 'unit_price', mi.price, 'qty', q, 'line_total', mi.price * q);
  end loop;

  -- 8. customer + address upsert
  if v_phone is not null then
    insert into public.customers as c (phone, name, preferred_store, nit, razon_social)
    values (v_phone, v_name, st.id, nullif(payload->>'invoice_nit', ''), nullif(payload->>'invoice_name', ''))
    on conflict (phone) do update set name = coalesce(excluded.name, c.name), preferred_store = excluded.preferred_store,
      nit = coalesce(excluded.nit, c.nit), razon_social = coalesce(excluded.razon_social, c.razon_social)
    returning * into cust;
    if v_addr is not null then
      insert into public.customer_addresses as a (customer_id, address, reference, lat, lng)
      values (cust.id, v_addr, v_refer, v_lat, v_lng)
      on conflict (customer_id, address) do update set reference = coalesce(excluded.reference, a.reference), lat = coalesce(excluded.lat, a.lat), lng = coalesce(excluded.lng, a.lng), last_used_at = now();
    end if;
  end if;

  -- 9–10. number, insert
  insert into public.store_daily_counters as d (store_id, day, last_no) values (st.id, v_day, 1)
  on conflict (store_id, day) do update set last_no = d.last_no + 1 returning last_no into v_no;
  if v_service = 'delivery' then v_fee := coalesce(st.delivery_fee, 0); end if;

  begin
    insert into public.orders (code, client_ref, store_id, customer_id, channel, service, scheduled_for, customer_name, customer_phone,
      address, reference, lat, lng, notes, subtotal, delivery_fee, payment_method, created_by, order_no, business_day, possible_duplicate, invoice_nit, invoice_name)
    values (private.new_code(), v_ref, st.id, cust.id, v_channel, v_service, v_sched, v_name, v_phone,
      v_addr, v_refer, v_lat, v_lng, left(nullif(trim(payload->>'notes'), ''), 500), v_sub, v_fee, v_pm, auth.uid(), v_no, v_day,
      exists (select 1 from public.orders x where x.customer_phone = v_phone and x.store_id = st.id and x.subtotal = v_sub and x.created_at > now() - interval '3 minutes'),
      nullif(payload->>'invoice_nit', ''), nullif(payload->>'invoice_name', ''))
    returning * into o;
  exception when unique_violation then
    select * into o from public.orders where client_ref = v_ref;   -- concurrent duplicate
    if found then return private.order_result(o, true); end if;
    raise;
  end;
  insert into public.order_items (order_id, item_id, name, unit_price, qty, line_total)
  select o.id, l->>'id', l->>'name', (l->>'unit_price')::numeric, (l->>'qty')::int, (l->>'line_total')::numeric from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, status, note, actor) values (o.id, 'new', 'Pedido recibido (' || v_channel || ')', auth.uid());
  return private.order_result(o, false);
end $$;

-- ---------------------------------------------------------------- track_order (public, no phone / address)
create or replace function public.track_order(token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', o.code, 'order_no', o.order_no, 'status', o.status, 'service', o.service,
    'first_name', split_part(coalesce(o.customer_name, ''), ' ', 1),
    'created_at', o.created_at, 'scheduled_for', o.scheduled_for, 'total', o.total, 'delivery_fee', o.delivery_fee,
    'cancel_reason', (select r.label from public.cancel_reasons r where r.code = o.cancel_reason),
    'store', jsonb_build_object('name', s.name, 'whatsapp', s.whatsapp, 'prep_minutes', s.prep_minutes),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty) order by i.id) from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at) from public.order_events e where e.order_id = o.id), '[]'::jsonb))
  from public.orders o join public.stores s on s.id = o.store_id
  where o.tracking_token = token
$$;

-- ---------------------------------------------------------------- set_order_status (staff)
create or replace function public.set_order_status(p_order uuid, p_status public.order_status, p_note text default null, p_cancel_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.staff; o public.orders; mgr boolean; cr public.cancel_reasons;
begin
  select * into me from public.staff where user_id = auth.uid() and active;
  if not found then raise exception using message = 'forbidden'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception using message = 'not_found'; end if;
  if not (me.role in ('owner', 'admin') or me.store_id = o.store_id) then raise exception using message = 'forbidden'; end if;
  if o.status = p_status then return jsonb_build_object('ok', true, 'status', o.status); end if;
  mgr := me.role in ('owner', 'admin', 'manager');

  if o.status in ('delivered', 'cancelled') and not mgr then raise exception using message = 'reopen_needs_manager'; end if;
  if me.role = 'kitchen' and p_status not in ('confirmed', 'preparing', 'grilling', 'ready') then raise exception using message = 'kitchen_forbidden'; end if;
  if me.role = 'rider' and p_status not in ('out_for_delivery', 'delivered') then raise exception using message = 'rider_forbidden'; end if;
  if p_status = 'out_for_delivery' and o.service <> 'delivery' then raise exception using message = 'not_delivery'; end if;

  if p_status = 'cancelled' then
    select * into cr from public.cancel_reasons where code = p_cancel_reason;
    if not found then raise exception using message = 'cancel_reason_required'; end if;
    if cr.needs_note and coalesce(trim(p_note), '') = '' then raise exception using message = 'cancel_note_required'; end if;
    if private.status_rank(o.status) >= private.status_rank('preparing') and not mgr then raise exception using message = 'cancel_needs_manager'; end if;
  elsif o.status not in ('delivered', 'cancelled') and private.status_rank(p_status) < private.status_rank(o.status) and not mgr then
    raise exception using message = 'recall_needs_manager';
  end if;

  update public.orders set
    status = p_status,
    cancel_reason = case when p_status = 'cancelled' then p_cancel_reason else null end,
    confirmed_at = case when p_status = 'confirmed' then coalesce(confirmed_at, now()) else confirmed_at end,
    started_at = case when p_status = 'preparing' then coalesce(started_at, now()) else started_at end,
    cooking_at = case when p_status = 'grilling' then coalesce(cooking_at, now()) else cooking_at end,
    ready_at = case when p_status = 'ready' then coalesce(ready_at, now()) else ready_at end,
    dispatched_at = case when p_status = 'out_for_delivery' then coalesce(dispatched_at, now()) else dispatched_at end,
    delivered_at = case when p_status = 'delivered' then coalesce(delivered_at, now()) else delivered_at end,
    cancelled_at = case when p_status = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end,
    rider_id = case when me.role = 'rider' then me.user_id else rider_id end
  where id = o.id returning * into o;
  insert into public.order_events (order_id, status, note, actor) values (o.id, p_status, left(nullif(trim(p_note), ''), 300), me.user_id);
  return jsonb_build_object('ok', true, 'status', o.status);
end $$;

-- ---------------------------------------------------------------- staff admin
create or replace function public.admin_create_staff(p_email text, p_password text, p_full_name text, p_role public.staff_role, p_store text default null, p_phone text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me public.staff; uid uuid := gen_random_uuid(); em text := lower(trim(p_email));
begin
  select * into me from public.staff where user_id = auth.uid() and active and role in ('owner', 'admin');
  if not found then raise exception using message = 'forbidden'; end if;
  if p_role = 'owner' and me.role <> 'owner' then raise exception using message = 'owner_only'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception using message = 'weak_password'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception using message = 'invalid_email'; end if;
  if exists (select 1 from auth.users where email = em) then raise exception using message = 'email_taken'; end if;
  if p_role not in ('owner', 'admin') and p_store is null then raise exception using message = 'store_required'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_full_name), now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.staff (user_id, full_name, email, phone, role, store_id) values (uid, p_full_name, em, p_phone, p_role, case when p_role in ('owner', 'admin') then p_store else p_store end);
  return uid;
end $$;

create or replace function public.admin_update_staff(p_user uuid, p_role public.staff_role, p_store text, p_active boolean, p_full_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff; t public.staff;
begin
  select * into me from public.staff where user_id = auth.uid() and active and role in ('owner', 'admin');
  if not found then raise exception using message = 'forbidden'; end if;
  select * into t from public.staff where user_id = p_user;
  if not found then raise exception using message = 'not_found'; end if;
  if (t.role = 'owner' or p_role = 'owner') and me.role <> 'owner' then raise exception using message = 'owner_only'; end if;
  if p_user = me.user_id and (p_role <> me.role or not p_active) then raise exception using message = 'cannot_demote_self'; end if;
  if p_role not in ('owner', 'admin') and p_store is null then raise exception using message = 'store_required'; end if;
  update public.staff set role = p_role, store_id = p_store, active = p_active, full_name = coalesce(nullif(trim(p_full_name), ''), full_name) where user_id = p_user;
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff; t public.staff;
begin
  select * into me from public.staff where user_id = auth.uid() and active and role in ('owner', 'admin');
  if not found then raise exception using message = 'forbidden'; end if;
  select * into t from public.staff where user_id = p_user;
  if not found then raise exception using message = 'not_found'; end if;
  if t.role = 'owner' and me.role <> 'owner' then raise exception using message = 'owner_only'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception using message = 'weak_password'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

-- ---------------------------------------------------------------- reports
create or replace function public.report_summary(p_from date, p_to date, p_store text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.staff; v_store text := p_store; tz constant text := 'America/La_Paz'; res jsonb;
begin
  select * into me from public.staff where user_id = auth.uid() and active and role in ('owner', 'admin', 'manager', 'cashier');
  if not found then raise exception using message = 'forbidden'; end if;
  if me.role not in ('owner', 'admin') then v_store := me.store_id; end if;
  with base as (
    select o.* from public.orders o where o.business_day between p_from and p_to and (v_store is null or o.store_id = v_store)
  ), ok as (select * from base where status <> 'cancelled'),
  done as (select * from ok where coalesce(delivered_at, ready_at) is not null)
  select jsonb_build_object(
    'orders', (select count(*) from ok),
    'revenue', (select coalesce(sum(total), 0) from ok),
    'avg_ticket', (select round(coalesce(avg(total), 0), 2) from ok),
    'cancelled', (select count(*) from base where status = 'cancelled'),
    'cancelled_pct', (select round(100.0 * count(*) filter (where status = 'cancelled') / nullif(count(*), 0), 1) from base),
    'customers', (select count(distinct customer_id) from ok),
    'new_customers', (select count(*) from public.customers c where (c.first_order_at at time zone tz)::date between p_from and p_to and exists (select 1 from ok where ok.customer_id = c.id)),
    'avg_prep_min', (select round(avg(extract(epoch from ready_at - confirmed_at) / 60)::numeric, 1) from ok where ready_at is not null and confirmed_at is not null),
    'avg_out_door_min', (select round(avg(extract(epoch from dispatched_at - created_at) / 60)::numeric, 1) from ok where dispatched_at is not null),
    'avg_delivery_min', (select round(avg(extract(epoch from delivered_at - dispatched_at) / 60)::numeric, 1) from ok where delivered_at is not null and dispatched_at is not null),
    'late_pct', (select round(100.0 * count(*) filter (where coalesce(delivered_at, ready_at) - created_at > interval '45 minutes') / nullif(count(*), 0), 1) from done),
    'by_day', (select coalesce(jsonb_agg(x order by x->>'day'), '[]') from (select jsonb_build_object('day', business_day, 'orders', count(*), 'revenue', sum(total)) x from ok group by business_day) t),
    'by_hour', (select coalesce(jsonb_agg(x order by (x->>'hour')::int), '[]') from (select jsonb_build_object('hour', h, 'orders', count(*)) x from (select extract(hour from created_at at time zone tz)::int h from ok) hh group by h) t),
    'by_store', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('store', store_id, 'orders', count(*), 'revenue', sum(total)) x from ok group by store_id) t),
    'by_channel', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('channel', channel, 'orders', count(*), 'revenue', sum(total)) x from ok group by channel) t),
    'by_service', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('service', service, 'orders', count(*), 'revenue', sum(total)) x from ok group by service) t),
    'top_items', (select coalesce(jsonb_agg(x order by (x->>'qty')::int desc), '[]') from (select jsonb_build_object('item', i.name, 'qty', sum(i.qty), 'revenue', sum(i.line_total)) x from public.order_items i join ok on ok.id = i.order_id group by i.name order by sum(i.qty) desc limit 15) t),
    'cancel_reasons', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('reason', coalesce(r.label, b.cancel_reason), 'count', count(*)) x from base b left join public.cancel_reasons r on r.code = b.cancel_reason where b.status = 'cancelled' group by coalesce(r.label, b.cancel_reason)) t)
  ) into res;
  return res;
end $$;

-- ---------------------------------------------------------------- grants
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.place_order(jsonb), public.track_order(uuid), public.normalize_phone(text) to anon, authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, text, text),
  public.admin_create_staff(text, text, text, public.staff_role, text, text),
  public.admin_update_staff(uuid, public.staff_role, text, boolean, text),
  public.admin_set_password(uuid, text),
  public.report_summary(date, date, text) to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function private.my_staff(), private.is_admin(), private.is_staff(), private.has_role(public.staff_role[]), private.can_store(text) to authenticated;
