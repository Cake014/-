-- ============================================================================
-- 玄稿 (GENKO/GENKOU) — Supabase スキーマ
-- ============================================================================
-- 使い方（SETUP.md も参照）:
--   1. https://supabase.com で無料アカウント・新規プロジェクトを作成する
--      （アカウント作成はユーザー自身で行ってください。本ファイルはSQLの中身のみ提供します）
--   2. プロジェクトの SQL Editor を開き、このファイルの内容を全文貼り付けて実行する
--   3. プロジェクトの Settings → API から Project URL と anon public key を取得し、
--      js/genko-config.js に設定する
--
-- 設計方針:
--   - サーバーコードを持たない静的サイトから、匿名キー（anon key）だけで
--     直接読み書きできるように、Row Level Security (RLS) で権限を絞り込む。
--   - 匿名ユーザーができるのは「公開済み作品の閲覧」「新規作品の投稿（公開状態で作成）」
--     「PVカウントの加算（専用関数経由のみ）」の3つだけ。更新・削除・非公開化は
--     Supabaseダッシュボード（プロジェクト所有者のみアクセス可）から行う想定。
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1. テーブル定義
-- --------------------------------------------------------------------------
create extension if not exists pgcrypto;

create table if not exists public.works (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 1 and 200),
  author_name    text not null check (char_length(author_name) between 1 and 50),
  genre          text not null check (genre in (
                   '小説（純文学）', '小説（大衆）', '戯曲', '随筆', '書評',
                   '日記', '紀行', '伝記', '詩', 'ノンフィクション'
                 )),
  synopsis       text not null default '' check (char_length(synopsis) <= 400),
  tags           text[] not null default '{}',
  body           text not null check (char_length(body) between 1 and 400000),
  chars_per_line integer not null default 20 check (chars_per_line between 10 and 60),
  lines_per_page integer not null default 20 check (lines_per_page between 8 and 60),
  status         text not null default 'published' check (status in ('published', 'hidden')),
  view_count     integer not null default 0 check (view_count >= 0),
  created_at     timestamptz not null default now()
);

comment on table public.works is '玄稿(GENKOU) 投稿作品。submit.html からの投稿先、works.html/work.html の読み出し元。';
comment on column public.works.status is 'published=一般公開 / hidden=非公開（ダッシュボードから手動運用。将来のP2要件：コンテスト選考期間中の非公開切替もここを使う想定）';
comment on column public.works.view_count is '閲覧ページの表示のたびに increment_view_count() 経由で加算される概算PV。詳細な流入経路分析はGA4側で行う。';

create index if not exists works_status_created_at_idx
  on public.works (status, created_at desc);
create index if not exists works_genre_idx
  on public.works (genre) where status = 'published';

-- --------------------------------------------------------------------------
-- 2. Row Level Security
-- --------------------------------------------------------------------------
alter table public.works enable row level security;

-- 公開済み作品のみ、誰でも閲覧可能
drop policy if exists works_public_select on public.works;
create policy works_public_select
  on public.works for select
  to anon, authenticated
  using (status = 'published');

-- 誰でも新規投稿できるが、常に status='published' としてのみ作成可能
-- （非公開状態での投稿や、他人の作品を装った更新はできない）
drop policy if exists works_public_insert on public.works;
create policy works_public_insert
  on public.works for insert
  to anon, authenticated
  with check (status = 'published');

-- update / delete のポリシーはあえて作成しない
-- → 匿名キーからの更新・削除は一切できない（非公開化や修正はダッシュボードから行う）

-- --------------------------------------------------------------------------
-- 3. PVカウント用関数（RLSを迂回して view_count だけを安全に加算する）
-- --------------------------------------------------------------------------
create or replace function public.increment_view_count(work_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.works
  set view_count = view_count + 1
  where id = work_id and status = 'published';
end;
$$;

revoke all on function public.increment_view_count(uuid) from public;
grant execute on function public.increment_view_count(uuid) to anon, authenticated;

-- ============================================================================
-- 以上でスキーマ適用は完了です。SETUP.md の手順3（キーの設定）に進んでください。
-- ============================================================================
