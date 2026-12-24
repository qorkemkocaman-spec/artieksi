-- ============================================================
-- ARTIEKSİ PWA v3.9.22 - SUPABASE VERİTABANI ŞEMASI VE GÜVENLİK (RLS)
-- Supabase Dashboard -> SQL Editor -> New Query içine yapıştırıp RUN'a basın.
-- (v1.0 üzerine tekrar çalıştırılabilir; idempotent yapıdadır.)
-- ============================================================

-- 1. Çoklu Bütçe Grupları (Kişisel, Aile, İş vb.)
create table if not exists public.budget_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Kişisel Bütçem',
  invite_code text unique not null,
  base_currency text not null default 'TRY',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2. Grup Üyeleri (Çoklu Grup + Ortak Bütçe Paylaşımı)
create table if not exists public.group_members (
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Üye',
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- 3. Kredi Kartları & Ekstre Takibi
create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  name text not null,
  last4 text default '',
  credit_limit numeric(14, 2) not null default 0 check (credit_limit >= 0),
  currency text not null default 'TRY',
  cutoff_day integer not null default 15 check (cutoff_day between 1 and 31),
  due_day integer not null default 25 check (due_day between 1 and 31),
  color text not null default '#0f172a',
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_credit_cards_group on public.credit_cards(group_id);

-- 4. Gelir, Gider, Fatura, Taksit ve Tekrarlayan Ödemeler
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  series_id uuid,
  card_id uuid references public.credit_cards(id) on delete set null,
  type text not null check (type in ('expense', 'income')),
  title text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null default 'TRY',
  category text not null default 'Diğer',
  subcategory text default '',
  payment_method text not null default 'card',
  due_date date not null,
  is_paid boolean not null default false,
  paid_at timestamptz,
  recurrence text not null default 'none' check (recurrence in ('none', 'monthly', 'weekly', 'yearly')),
  installment_index integer not null default 1 check (installment_index >= 1),
  installment_total integer not null default 1 check (installment_total >= 1),
  notes text default '',
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- v1.0'dan yükseltme uyumluluğu: card_id sütunu yoksa ekle
alter table public.transactions add column if not exists card_id uuid references public.credit_cards(id) on delete set null;

create index if not exists idx_transactions_group_date on public.transactions(group_id, due_date);
create index if not exists idx_transactions_series on public.transactions(series_id);
create index if not exists idx_transactions_card on public.transactions(card_id);

-- 5. Enflasyonlu Birikim Hedefleri
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  title text not null,
  target_amount numeric(14, 2) not null check (target_amount > 0),
  current_amount numeric(14, 2) not null default 0 check (current_amount >= 0),
  monthly_contribution numeric(14, 2) not null default 0 check (monthly_contribution >= 0),
  currency text not null default 'TRY',
  annual_inflation numeric(6, 2) not null default 32,
  annual_return numeric(6, 2) not null default 40,
  start_date date not null default current_date,
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 6. Özel Kategoriler
create table if not exists public.custom_categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  type text not null check (type in ('expense', 'income')),
  name text not null,
  subcategories jsonb not null default '[]'::jsonb,
  color text not null default '#10b981'
);


-- 7. Kişisel Finans Testi & 5 Adımlı Finansal Denge Yolculuğu (Kullanıcı Bazlı Bulut Senkron)
create table if not exists public.finance_coach_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  test_history jsonb not null default '[]'::jsonb,
  roadmap_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);


-- 8. Varlıklar, Net Servet Geçmişi & Kategori Harcama Limitleri (v3.6 Grup Bazlı Bulut Senkron)
create table if not exists public.group_extensions (
  group_id uuid primary key references public.budget_groups(id) on delete cascade,
  assets jsonb not null default '[]'::jsonb,
  category_limits jsonb not null default '{}'::jsonb,
  net_worth_history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 9. Davet kodu kaba kuvvet koruması (rate limit)
create table if not exists public.group_join_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  fail_count integer not null default 0,
  window_start timestamptz not null default now()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLİTİKALARI
-- ============================================================
alter table public.budget_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.credit_cards enable row level security;
alter table public.transactions enable row level security;
alter table public.savings_goals enable row level security;
alter table public.custom_categories enable row level security;
alter table public.finance_coach_state enable row level security;
alter table public.group_extensions enable row level security;
alter table public.group_join_attempts enable row level security;

create or replace function public.is_group_member(target_group_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = target_group_id and user_id = auth.uid()
  );
$$;

drop policy if exists "group_select" on public.budget_groups;
create policy "group_select" on public.budget_groups
  for select using (public.is_group_member(id) or created_by = auth.uid());

drop policy if exists "group_insert" on public.budget_groups;
create policy "group_insert" on public.budget_groups
  for insert with check (auth.uid() = created_by);

drop policy if exists "group_update" on public.budget_groups;
create policy "group_update" on public.budget_groups
  for update using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- Grup sahibi (created_by) alanının üyeler tarafından değiştirilip grubun ele geçirilmesini engelle
create or replace function public.prevent_group_owner_hijack()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.created_by is distinct from old.created_by and auth.uid() is not null then
    raise exception 'Grup sahibi (created_by) değiştirilemez.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_group_owner_hijack on public.budget_groups;
create trigger trg_prevent_group_owner_hijack
  before update on public.budget_groups
  for each row execute function public.prevent_group_owner_hijack();

-- group_id değişmezliği ve transactions.card_id aynı grup bütünlüğü tetikleyicileri
create or replace function public.prevent_group_id_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.group_id is distinct from old.group_id then
    raise exception 'group_id değiştirilemez.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tx_group_immutable on public.transactions;
create trigger trg_tx_group_immutable before update on public.transactions for each row execute function public.prevent_group_id_change();
drop trigger if exists trg_cards_group_immutable on public.credit_cards;
create trigger trg_cards_group_immutable before update on public.credit_cards for each row execute function public.prevent_group_id_change();
drop trigger if exists trg_goals_group_immutable on public.savings_goals;
create trigger trg_goals_group_immutable before update on public.savings_goals for each row execute function public.prevent_group_id_change();
drop trigger if exists trg_cats_group_immutable on public.custom_categories;
create trigger trg_cats_group_immutable before update on public.custom_categories for each row execute function public.prevent_group_id_change();

create or replace function public.enforce_tx_card_same_group()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.card_id is not null and not exists (
    select 1 from public.credit_cards c where c.id = new.card_id and c.group_id = new.group_id
  ) then
    raise exception 'Seçili kredi kartı bu bütçe grubuna ait değil.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tx_card_same_group on public.transactions;
create trigger trg_tx_card_same_group before insert or update on public.transactions for each row execute function public.enforce_tx_card_same_group();

drop policy if exists "group_delete" on public.budget_groups;
create policy "group_delete" on public.budget_groups
  for delete using (created_by = auth.uid());

drop policy if exists "members_select" on public.group_members;
create policy "members_select" on public.group_members
  for select using (public.is_group_member(group_id) or user_id = auth.uid());

-- Doğrudan INSERT sadece grubun kurucusuna izin verir; davetliler join_group_by_code RPC'si ile katılır
drop policy if exists "members_insert" on public.group_members;
create policy "members_insert" on public.group_members
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.budget_groups bg
      where bg.id = group_id and bg.created_by = auth.uid()
    )
  );

drop policy if exists "members_delete" on public.group_members;
create policy "members_delete" on public.group_members
  for delete using (
    (user_id = auth.uid() and role <> 'owner')
    or (
      role <> 'owner'
      and exists (
        select 1 from public.budget_groups bg
        where bg.id = group_id and bg.created_by = auth.uid()
      )
    )
  );

drop policy if exists "cards_all_members" on public.credit_cards;
create policy "cards_all_members" on public.credit_cards
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "tx_all_members" on public.transactions;
create policy "tx_all_members" on public.transactions
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "goals_all_members" on public.savings_goals;
create policy "goals_all_members" on public.savings_goals
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "cats_all_members" on public.custom_categories;
create policy "cats_all_members" on public.custom_categories
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "coach_state_owner" on public.finance_coach_state;
create policy "coach_state_owner" on public.finance_coach_state
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "group_ext_members" on public.group_extensions;
create policy "group_ext_members" on public.group_extensions
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

drop policy if exists "join_attempts_none" on public.group_join_attempts;
create policy "join_attempts_none" on public.group_join_attempts
  for all using (false) with check (false);


-- ============================================================
-- DAVET KODU İLE ORTAK BÜTÇEYE KATILMA (RPC)
-- ============================================================
create or replace function public.join_group_by_code(p_code text, p_display_name text default 'Üye')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_code text;
  v_fails integer;
  v_win timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Giriş yapmalısınız.';
  end if;

  select fail_count, window_start into v_fails, v_win
  from public.group_join_attempts
  where user_id = auth.uid();

  if v_win is not null and v_win > now() - interval '15 minutes' and coalesce(v_fails, 0) >= 5 then
    raise exception 'Çok fazla hatalı davet kodu denemesi. Lütfen 15 dakika sonra tekrar deneyin.';
  end if;

  v_code := upper(trim(coalesce(p_code, '')));
  if length(v_code) < 6 then
    raise exception 'Geçersiz davet kodu.';
  end if;

  select id into v_group_id
  from public.budget_groups
  where upper(invite_code) = v_code
  limit 1;

  if v_group_id is null then
    insert into public.group_join_attempts (user_id, fail_count, window_start)
    values (auth.uid(), 1, now())
    on conflict (user_id) do update set
      fail_count = case when group_join_attempts.window_start > now() - interval '15 minutes'
                        then group_join_attempts.fail_count + 1 else 1 end,
      window_start = case when group_join_attempts.window_start > now() - interval '15 minutes'
                          then group_join_attempts.window_start else now() end;
    raise exception 'Geçersiz davet kodu.';
  end if;

  delete from public.group_join_attempts where user_id = auth.uid();

  insert into public.group_members (group_id, user_id, display_name, role)
  values (v_group_id, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Üye'), 'member')
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

-- ============================================================
-- REALTIME (CANLI SENKRONİZASYON)
-- ============================================================
do $$ begin alter publication supabase_realtime add table public.budget_groups; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.group_members; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.transactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.savings_goals; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.credit_cards; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.custom_categories; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.finance_coach_state; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.group_extensions; exception when duplicate_object then null; end $$;

-- ============================================================
-- TABLO VE FONKSİYON ERİŞİM İZİNLERİ (GRANT / REVOKE)
-- ("permission denied for table budget_groups" hatasını önler)
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on table public.group_join_attempts from anon, authenticated;
grant usage, select on all sequences in schema public to authenticated;
REVOKE ALL ON FUNCTION public.join_group_by_code(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_group_member(uuid) FROM PUBLIC, anon;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.join_group_by_code(text, text) to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
