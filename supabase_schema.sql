-- ============================================================
-- ARTIEKSİ PWA - SUPABASE VERİTABANI ŞEMASI VE GÜVENLİK (RLS)
-- Supabase Dashboard -> SQL Editor -> New Query içine yapıştırıp RUN'a basın.
-- ============================================================

-- 1. Ortak Bütçe Grupları
create table if not exists public.budget_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Aile Bütçemiz',
  invite_code text unique not null,
  base_currency text not null default 'TRY',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2. Grup Üyeleri (Ortak Bütçe Paylaşımı)
create table if not exists public.group_members (
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Üye',
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- 3. Gelir, Gider, Fatura, Taksit ve Tekrarlayan Ödemeler
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  series_id uuid,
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
  installment_index integer not null default 1,
  installment_total integer not null default 1,
  notes text default '',
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_group_date on public.transactions(group_id, due_date);
create index if not exists idx_transactions_series on public.transactions(series_id);

-- 4. Enflasyonlu Birikim Hedefleri
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  title text not null,
  target_amount numeric(14, 2) not null,
  current_amount numeric(14, 2) not null default 0,
  monthly_contribution numeric(14, 2) not null default 0,
  currency text not null default 'TRY',
  annual_inflation numeric(6, 2) not null default 30,
  annual_return numeric(6, 2) not null default 35,
  start_date date not null default current_date,
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 5. Özel Kategoriler
create table if not exists public.custom_categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.budget_groups(id) on delete cascade,
  type text not null check (type in ('expense', 'income')),
  name text not null,
  subcategories jsonb not null default '[]'::jsonb,
  color text not null default '#10b981'
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLİTİKALARI
-- ============================================================
alter table public.budget_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.transactions enable row level security;
alter table public.savings_goals enable row level security;
alter table public.custom_categories enable row level security;

-- Yardımcı fonksiyon: Kullanıcı bu grubun üyesi mi?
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

-- budget_groups politikaları
drop policy if exists "group_select" on public.budget_groups;
create policy "group_select" on public.budget_groups
  for select using (public.is_group_member(id) or created_by = auth.uid());

drop policy if exists "group_insert" on public.budget_groups;
create policy "group_insert" on public.budget_groups
  for insert with check (auth.uid() = created_by);

drop policy if exists "group_update" on public.budget_groups;
create policy "group_update" on public.budget_groups
  for update using (public.is_group_member(id));

-- group_members politikaları
drop policy if exists "members_select" on public.group_members;
create policy "members_select" on public.group_members
  for select using (public.is_group_member(group_id) or user_id = auth.uid());

drop policy if exists "members_insert" on public.group_members;
create policy "members_insert" on public.group_members
  for insert with check (user_id = auth.uid());

drop policy if exists "members_delete" on public.group_members;
create policy "members_delete" on public.group_members
  for delete using (user_id = auth.uid());

-- transactions politikaları
drop policy if exists "tx_all_members" on public.transactions;
create policy "tx_all_members" on public.transactions
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- savings_goals politikaları
drop policy if exists "goals_all_members" on public.savings_goals;
create policy "goals_all_members" on public.savings_goals
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- custom_categories politikaları
drop policy if exists "cats_all_members" on public.custom_categories;
create policy "cats_all_members" on public.custom_categories
  for all using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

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
begin
  if auth.uid() is null then
    raise exception 'Giriş yapmalısınız.';
  end if;

  select id into v_group_id
  from public.budget_groups
  where upper(invite_code) = upper(trim(p_code))
  limit 1;

  if v_group_id is null then
    raise exception 'Geçersiz davet kodu.';
  end if;

  insert into public.group_members (group_id, user_id, display_name, role)
  values (v_group_id, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Üye'), 'member')
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

-- ============================================================
-- REALTIME (CANLI SENKRONİZASYON) AÇMA
-- ============================================================
do $$
begin
  alter publication supabase_realtime add table public.transactions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.savings_goals;
exception when duplicate_object then null;
end $$;
