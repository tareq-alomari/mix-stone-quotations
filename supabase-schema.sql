-- supabase-schema.sql
-- شغّل هذا السكربت في محرر SQL داخل لوحة تحكم مشروعك على Supabase
-- بعد التشغيل، انسخ Project URL و anon/public key وضعهما في ملف .env محلي

-- 1. جدول الملفات الشخصية للمستخدمين (يربط Supabase auth.users ببيانات تطبيقنا)
create table if not exists public.profiles (
  id uuid references auth.users not null primary key,
  username text unique not null,
  full_name text,
  avatar_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- دالة تُنشئ 프로파يل تلقائياً عند تسجيل كل مستخدم جديد
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, username, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data->>'username', new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url');
  return new;
end;
$$ language plpgsql security definer;

-- مشغّل تلقائي عند إنشاء مستخدم جديد في Supabase Auth
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. جدول عروض الأسعار وطلبات السداد (المعيّن الأساسي)
-- نحتفظ بالتفاصيل في عمود JSONB (data) لتسهل migration من 구조ة localStorage الحالية
-- مع أعمدة مفهرسة للبحث والتصفية السريعة
create table if not exists public.quotes (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) not null,
  doc_type text not null check (doc_type in ('توريد','سداد')), -- توريد = عرض سعر، سداد = طلب سداد
  doc_no text not null, -- رقم الوثيقة مثل QT-2026-0001 أو PY-2026-0001
  rev integer not null default 0,
  client text not null,
  rep text not null, -- اسم المندوب
  site text,
  project text,
  element text,
  date text not null, -- YYYY-MM-DD
  status text not null check (status in ('مؤقت','معتمد')) default 'مؤقت',
  ap_date text, -- تاريخ الاعتماد
  signer text, -- اسم الموقّع المعتمد
  terms text, -- الشروط الإضافية
  data jsonb not null default '{}'::jsonb, -- كل التفاصيل (benodiat, أسعار, تواقيع صور, إلخ)
  created_at timestamptz default now(),
  updated_at timestamptz default now(),

  unique (user_id, doc_no, rev) -- منع تكرار نفس النسخة لنفس المستخدم
);

-- فهارس للبحث السريع
create index if not exists idx_quotes_user_id on public.quotes(user_id);
create index if not exists idx_quotes_doc_no on public.quotes(doc_no);
create index if not exists idx_quotes_user_type on public.quotes(user_id, doc_type);
create index if not exists idx_quotes_user_status on public.quotes(user_id, status);
create index if not exists idx_quotes_user_date on public.quotes(user_id, date);
create index if not exists idx_quotes_client on public.quotes(client);

-- 3. جدول إعدادات التطبيق لكل مستخدم (قوائم المناديب، الخطوط، النسخ الاحتياطية، إلخ)
create table if not exists public.app_settings (
  user_id uuid references public.profiles(id) not null primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

create index if not exists idx_app_settings_user_id on public.app_settings(user_id);

-- 4. جدول التواقيع المعتمدة (صور التواقيع تُرفع عبر Supabase Storage)
create table if not exists public.signers (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) not null,
  name text not null,
  image_url text, -- رابط الصورة في Supabase Storage
  created_at timestamptz default now()
);

create index if not exists idx_signers_user_id on public.signers(user_id);

-- 4. تفعيل Row Level Security (RLS)
-- كل مستخدم يرى بياناته فقط ولا يستطيع العبث ببيانات الآخرين

alter table public.profiles enable row level security;
alter table public.quotes enable row level security;
alter table public.signers enable row level security;
alter table public.app_settings enable row level security;

-- سياسات الأمان على الملفات الشخصية
create policy "Users can view their own profile"
  on public.profiles for select
  using ( auth.uid() = id );

create policy "Users can update their own profile"
  on public.profiles for update
  using ( auth.uid() = id );

-- سياسات الأمان على عروض الأسعار وطلبات السداد
create policy "Users can view their own quotes"
  on public.quotes for select
  using ( auth.uid() = user_id );

create policy "Users can insert their own quotes"
  on public.quotes for insert
  with check ( auth.uid() = user_id );

create policy "Users can update their own quotes"
  on public.quotes for update
  using ( auth.uid() = user_id );

create policy "Users can delete their own quotes"
  on public.quotes for delete
  using ( auth.uid() = user_id );

-- سياسات الأمان على التواقيع
create policy "Users can view their own signers"
  on public.signers for select
  using ( auth.uid() = user_id );

create policy "Users can insert their own signers"
  on public.signers for insert
  with check ( auth.uid() = user_id );

create policy "Users can update their own signers"
  on public.signers for update
  using ( auth.uid() = user_id );

create policy "Users can delete their own signers"
  on public.signers for delete
  using ( auth.uid() = user_id );

-- سياسات الأمان على إعدادات التطبيق
create policy "Users can view their own app settings"
  on public.app_settings for select
  using ( auth.uid() = user_id );

create policy "Users can insert their own app settings"
  on public.app_settings for insert
  with check ( auth.uid() = user_id );

create policy "Users can update their own app settings"
  on public.app_settings for update
  using ( auth.uid() = user_id );

create policy "Users can delete their own app settings"
  on public.app_settings for delete
  using ( auth.uid() = user_id );

-- 5. دالة تحديث updated_at تلقائياً عند تعديل أي سجل
create or replace function public.update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger update_quotes_updated_at
  before update on public.quotes
  for each row execute procedure public.update_updated_at_column();

create trigger update_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.update_updated_at_column();

-- 6. تعليماتbucket Storage للتواقيع (تُنفذ عبر واجهة Supabase أو SQL إذا توفّر الامتياز)
-- ينصح بإنشاء bucket عام باسم 'signers' عبر لوحة تحكم Supabase → Storage
-- وجعل сета policies تسمح للمستخدم برفع وقراءة صوره فقط
