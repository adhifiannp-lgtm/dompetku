-- Mirror of the on-device ledger. Not used by the web preview.

create table if not exists profiles (
  id uuid primary key,
  name text not null default '',
  email text,
  first_day_of_month int not null default 1 check (first_day_of_month between 1 and 28),
  locale text not null default 'id',
  base_currency text not null default 'IDR',
  pin_enabled boolean not null default false,
  biometric_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists wallets (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  icon text not null default 'wallet',
  color text,
  type text not null check (type in ('cash','bank','ewallet','goal','credit','other')),
  currency text not null default 'IDR',
  include_in_total boolean not null default true,
  opening_balance bigint not null default 0,
  credit_limit bigint,
  due_day int check (due_day between 1 and 28),
  goal_amount bigint,
  goal_deadline date,
  sort_order int not null default 0,
  archived boolean not null default false,
  is_shared boolean not null default false,
  owner_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  icon text not null default 'circle',
  type text not null check (type in ('expense','income','debt_loan')),
  parent_id uuid references categories(id),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists wallet_categories (
  wallet_id uuid not null references wallets(id),
  category_id uuid not null references categories(id),
  is_active boolean not null default true,
  primary key (wallet_id, category_id)
);

create table if not exists transactions (
  id uuid primary key,
  user_id uuid not null,
  wallet_id uuid not null references wallets(id),
  category_id uuid not null references categories(id),
  amount bigint not null check (amount > 0),
  direction text not null check (direction in ('in','out','transfer')),
  date date not null,
  note text not null default '',
  exclude_from_report boolean not null default false,
  receipt_path text,
  receipt_url text,
  transfer_group_id uuid,
  destination_wallet_id uuid,
  recurring_rule_id uuid,
  split_parent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists budgets (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  wallet_scope text not null check (wallet_scope in ('all','single')),
  wallet_id uuid,
  period_type text not null check (period_type in ('week','month','quarter','custom')),
  start_date date not null,
  end_date date not null,
  amount bigint not null,
  mode text not null check (mode in ('single_category','multi_category','all_categories')),
  category_ids jsonb not null default '[]',
  is_finished boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists recurring_rules (
  id uuid primary key,
  user_id uuid not null,
  wallet_id uuid not null,
  category_id uuid not null,
  amount bigint not null,
  note text not null default '',
  direction text not null check (direction in ('in','out')),
  frequency text not null check (frequency in ('daily','weekly','monthly','yearly')),
  interval int not null default 1,
  start_date date not null,
  end_date date,
  remind_days_before int not null default 1,
  next_run_at date not null,
  is_active boolean not null default true
);

create table if not exists notification_log (
  id uuid primary key,
  user_id uuid not null,
  type text not null check (type in ('budget_75','budget_100','bill_due','credit_due')),
  sent_at timestamptz not null default now(),
  payload text not null default '',
  ref_key text not null
);

create table if not exists sync_meta (
  user_id uuid not null,
  table_name text not null,
  last_pulled_at timestamptz,
  last_pushed_at timestamptz,
  primary key (user_id, table_name)
);
