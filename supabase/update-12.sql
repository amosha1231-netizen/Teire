-- עדכון 12: 💬 דיון על כל שאלה באתר, ודיווח "יש כאן טעות" מתוך הדיון.
-- Supabase -> SQL Editor -> New query -> מדביקים את כל הקובץ -> Run. אפשר להריץ יותר מפעם אחת.
--
-- איך זה עובד:
--   * כל אחד יכול לכתוב תגובה על שאלה, בלי להתחבר. רק דרך הפונקציה discuss_post, שבודקת אורך, קצב, מילים וקישורים.
--   * בהתחלה כל תגובה מחכה לאישור המנהל (discuss_settings.premod = true). אפשר לשנות בלשונית "ניהול".
--   * תגובה עם קישור, אימייל, מספר טלפון או מילה גסה תמיד מחכה לאישור, גם כשהאישור המוקדם כבוי.
--   * שלושה שחקנים שמסמנים תגובה כפוגענית מחזירים אותה להמתנה עד שהמנהל בודק.
--   * המנהל יכול לחסום כותב (לפי המזהה הסודי שנשמר רק בדפדפן שלו), להסתיר, למחוק, ולענות בשם צוות האתר.
--   * המזהה הסודי של הכותב לא נשלח אף פעם לשחקנים אחרים.

create table if not exists public.discussions (
  id bigint generated always as identity primary key,
  qkey text not null check (char_length(qkey) <= 500),
  place text check (char_length(place) <= 60),
  question text not null check (char_length(question) <= 400),
  name text not null check (char_length(name) between 1 and 20),
  body text not null check (char_length(body) between 2 and 500),
  kind text not null default 'comment' check (kind in ('comment', 'error')),
  status text not null default 'pending' check (status in ('pending', 'visible', 'hidden')),
  is_team boolean not null default false,
  resolved boolean not null default false,
  flags integer not null default 0,
  client text check (client ~ '^[0-9a-f]{32}$'),
  auto_held text,
  created_at timestamptz not null default now()
);
create index if not exists discussions_qkey_idx on public.discussions (qkey, status);
create index if not exists discussions_status_idx on public.discussions (status, created_at desc);
create index if not exists discussions_client_idx on public.discussions (client, created_at desc);

create table if not exists public.discuss_flags (
  comment_id bigint not null references public.discussions(id) on delete cascade,
  client text not null check (client ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  primary key (comment_id, client)
);

create table if not exists public.discuss_blocked (
  client text primary key check (client ~ '^[0-9a-f]{32}$'),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.discuss_settings (
  id integer primary key default 1 check (id = 1),
  premod boolean not null default true
);
insert into public.discuss_settings (id) values (1) on conflict (id) do nothing;

alter table public.discussions enable row level security;
alter table public.discuss_flags enable row level security;
alter table public.discuss_blocked enable row level security;
alter table public.discuss_settings enable row level security;
revoke all on public.discussions, public.discuss_flags, public.discuss_blocked, public.discuss_settings from anon, authenticated;
-- שחקנים לא נוגעים בטבלאות ישירות, רק דרך הפונקציות למטה. המנהל (מחובר) קורא ומעדכן.
grant select, update, delete on public.discussions to authenticated;
grant select, insert, delete on public.discuss_blocked to authenticated;
grant select, update on public.discuss_settings to authenticated;

drop policy if exists "admins manage discussions" on public.discussions;
create policy "admins manage discussions" on public.discussions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins manage blocked" on public.discuss_blocked;
create policy "admins manage blocked" on public.discuss_blocked
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins manage discuss settings" on public.discuss_settings;
create policy "admins manage discuss settings" on public.discuss_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- מה מחזיק תגובה לבדיקה: קישורים, אימייל, טלפון, ומילים שאסור בדיון של ילדים
create or replace function public.discuss_hold_reason(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when p ~* '(https?://|www\.|\m[a-z0-9-]+\.(com|co|il|net|org|me|ly|io|app|gg|tv)\M|t\.me|wa\.me|chat\.whatsapp)' then 'link'
    when p ~ '[^ @]+@[^ @]+\.[a-zA-Z]' then 'email'
    when regexp_replace(p, '[ \-\.\(\)\+]', '', 'g') ~ '[0-9]{7,}' then 'phone'
    when p ~* '(^|[^א-ת])(זונה|זונות|מזדיין|זין|כוס אמא|כוסאמק|כוס אמק|שרמוטה|מניאק|חרא|מפגר|דביל|אידיוט|סקס|פורנו|תתאבד)([^א-ת]|$)' then 'words'
    when p ~* '\m(fuck|shit|bitch|dick|nigg|porn|sex|kill yourself)' then 'words'
    when p ~ '(.)\1{9,}' then 'spam'
    else null end;
$$;

-- כתיבת תגובה. מחזירה 'visible' או 'pending' (מחכה לאישור).
create or replace function public.discuss_post(p_qkey text, p_place text, p_question text, p_name text, p_body text, p_kind text, p_client text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_team boolean := public.is_admin();
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_name text := left(btrim(coalesce(p_name, '')), 20);
  v_hold text;
  v_status text;
begin
  if char_length(v_body) < 2 or char_length(v_body) > 500 then raise exception 'bad length'; end if;
  if p_kind not in ('comment', 'error') then raise exception 'bad kind'; end if;
  if char_length(coalesce(p_qkey, '')) = 0 or char_length(p_qkey) > 500 or char_length(coalesce(p_question, '')) = 0 then raise exception 'bad question'; end if;
  if v_team then
    v_name := 'צוות האתר';
    v_status := 'visible';
  else
    if p_client is null or p_client !~ '^[0-9a-f]{32}$' then raise exception 'bad client'; end if;
    if v_name = '' then v_name := 'אורח'; end if;
    if exists (select 1 from public.discuss_blocked where client = p_client) then raise exception 'blocked'; end if;
    -- קצב: תגובה אחת כל 20 שניות, עד 20 ביום לכל כותב, ועד 300 בשעה בכל האתר
    if exists (select 1 from public.discussions where client = p_client and created_at > now() - interval '20 seconds') then raise exception 'too fast'; end if;
    if (select count(*) from public.discussions where client = p_client and created_at > now() - interval '1 day') >= 20 then raise exception 'too many'; end if;
    if (select count(*) from public.discussions where created_at > now() - interval '1 hour') >= 300 then raise exception 'busy'; end if;
    -- אותה תגובה בדיוק פעמיים על אותה שאלה
    if exists (select 1 from public.discussions where client = p_client and qkey = p_qkey and body = v_body) then raise exception 'duplicate'; end if;
    v_hold := coalesce(public.discuss_hold_reason(v_body), public.discuss_hold_reason(v_name));
    v_status := case when v_hold is not null or (select premod from public.discuss_settings where id = 1) then 'pending' else 'visible' end;
  end if;
  insert into public.discussions (qkey, place, question, name, body, kind, status, is_team, client, auto_held)
  values (p_qkey, left(p_place, 60), left(p_question, 400), v_name, v_body, p_kind, v_status, v_team, case when v_team then null else p_client end, v_hold);
  return v_status;
end;
$$;
revoke all on function public.discuss_post(text, text, text, text, text, text, text) from public;
grant execute on function public.discuss_post(text, text, text, text, text, text, text) to anon, authenticated;

-- התגובות הגלויות על שאלה אחת (בלי המזהה הסודי)
create or replace function public.discuss_list(p_qkey text)
returns table (id bigint, name text, body text, kind text, is_team boolean, resolved boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, d.body, d.kind, d.is_team, d.resolved, d.created_at from public.discussions d
  where d.qkey = p_qkey and d.status = 'visible' order by d.created_at limit 200;
$$;
revoke all on function public.discuss_list(text) from public;
grant execute on function public.discuss_list(text) to anon, authenticated;

-- כמה תגובות גלויות יש לכל שאלה (לכפתור "💬 דיון (3)")
create or replace function public.discuss_counts(p_keys text[])
returns table (qkey text, n bigint)
language sql stable security definer set search_path = public as $$
  select d.qkey, count(*) from public.discussions d
  where d.qkey = any (p_keys[1:50]) and d.status = 'visible' group by d.qkey;
$$;
revoke all on function public.discuss_counts(text[]) from public;
grant execute on function public.discuss_counts(text[]) to anon, authenticated;

-- סימון תגובה כפוגענית. כל כותב פעם אחת; אחרי 3 סימונים התגובה חוזרת להמתנה.
create or replace function public.discuss_flag(p_id bigint, p_client text)
returns void language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if p_client is null or p_client !~ '^[0-9a-f]{32}$' then raise exception 'bad client'; end if;
  insert into public.discuss_flags (comment_id, client) values (p_id, p_client) on conflict do nothing;
  if not found then return; end if;
  update public.discussions set flags = flags + 1 where id = p_id returning flags into v_n;
  if v_n >= 3 then update public.discussions set status = 'pending' where id = p_id and status = 'visible' and not is_team; end if;
end;
$$;
revoke all on function public.discuss_flag(bigint, text) from public;
grant execute on function public.discuss_flag(bigint, text) to anon, authenticated;

-- חסימת הכותב של תגובה (רק מנהל). כל התגובות שלו מוסתרות.
create or replace function public.discuss_block(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_client text;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  select client into v_client from public.discussions where id = p_id;
  if v_client is null then return; end if;
  insert into public.discuss_blocked (client, note) values (v_client, 'comment ' || p_id) on conflict do nothing;
  update public.discussions set status = 'hidden' where client = v_client;
end;
$$;
revoke all on function public.discuss_block(bigint) from public;
grant execute on function public.discuss_block(bigint) to authenticated;
