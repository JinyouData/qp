-- ============================================================
-- 0016 · 官网首屏「OE 号免费试查」安全数据层
--
-- 目标：让官网匿名访客能免费试查一条 OE 的脱敏摘要，
--       同时满足三条硬约束：
--       1) 接口绝不查中控台 products 主表，只查本文件的脱敏视图；
--       2) 视图不含主供应商 / 来源价 / 具体适配车型清单，只有摘要字段；
--       3) 每个出口 IP 每天最多 3 次，原子计数，恶意并发也无法超领。
--
-- 执行：Supabase SQL Editor 粘贴运行（幂等，可重复跑）。
-- 关联代码：app/api/oe-lookup/route.ts、components/site/oe-lookup.tsx
-- ============================================================

-- ------------------------------------------------------------
-- 1) 脱敏视图：官网唯一的读入口
--    - 只暴露 oe_code / part_name / price（建议售价）/ margin（毛利带）
--      / fitment_count（适配数量，仅聚合数字，不含车型明细）
--    - 不含：supplier / 主供应商 / source_price / 来源价 / fitment_list 明细
--    - security_barrier = true：防止通过视图优化器侧信道探测底层列
-- ------------------------------------------------------------
drop view if exists public.oe_public_safe;
create view public.oe_public_safe
with (security_barrier = true) as
select
  oe_code,
  part_name,
  coalesce(nullif((price_range ->> 'avg')::numeric, 0),
           (price_range ->> 'max')::numeric, 0)::numeric(12, 2) as price,
  margin_band as margin,
  jsonb_array_length(fitment_list) as fitment_count
from public.oe_entries;

-- 视图默认以 owner（postgres / service_role 建表者）权限执行（security definer），
-- 底层 oe_entries 的 RLS 不影响；但必须收紧视图本身的授权：
-- 匿名 / 登录用户一律无权直连视图，只能通过官网 API（service_role）间接读取。
revoke all on public.oe_public_safe from public, anon, authenticated;
grant select on public.oe_public_safe to service_role;

-- ------------------------------------------------------------
-- 2) IP 频控账本：每个出口 IP 每天一条记录，原子递增
--    - 只存 IP 的 SHA-256 摘要前 32 位（不可逆，不存明文）
--    - bucket = ip_hash + 北京时间日期，天然按天重置
-- ------------------------------------------------------------
create table if not exists public.oe_free_query_log (
  bucket       text primary key,              -- '{ip_hash}@{yyyy-mm-dd}'
  ip_hash      text not null,
  day          text not null,
  used_count   integer not null default 0 check (used_count >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists oe_free_query_log_day_idx on public.oe_free_query_log (day);

alter table public.oe_free_query_log enable row level security;

drop policy if exists "oe_free_query_log_service_all" on public.oe_free_query_log;
create policy "oe_free_query_log_service_all" on public.oe_free_query_log
  for all
  to service_role
  using (true)
  with check (true);

-- ------------------------------------------------------------
-- 3) 原子「判定 + 扣 1 次」：一次事务内完成
--    insert ... on conflict do update 拿行级锁，串行化同一 bucket 的并发请求。
--    因此即使有人恶意并发 100 个请求，也只有前 3 个拿到 allowed=true，
--    不会出现「并发各读一次都是 2 -> 全部放行」的超发。
-- ------------------------------------------------------------
create or replace function public.oe_free_query_consume(
  p_bucket text,
  p_ip_hash text,
  p_day    text,
  p_limit  integer default 3
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit   integer := greatest(p_limit, 1);
  v_used    integer;
  v_allowed boolean;
begin
  -- 锁住（或创建）当前 IP+天的行；returning 拿到的是更新后的 used_count
  insert into public.oe_free_query_log (bucket, ip_hash, day, used_count)
  values (p_bucket, p_ip_hash, p_day, 0)
  on conflict (bucket) do update
    set updated_at = now()
  returning used_count into v_used;

  v_allowed := v_used < v_limit;

  if v_allowed then
    update public.oe_free_query_log
       set used_count = used_count + 1, updated_at = now()
     where bucket = p_bucket;
    v_used := v_used + 1;
  end if;

  return jsonb_build_object(
    'allowed',   v_allowed,
    'used',      v_used,
    'remaining', greatest(v_limit - v_used, 0)
  );
end;
$$;

-- 只给 service_role 执行权，匿名无法绕过官网 API 直接调数据库函数
revoke all on function public.oe_free_query_consume(text, text, text, integer) from public;
grant execute on function public.oe_free_query_consume(text, text, text, integer) to service_role;

-- 用法自检（在 SQL Editor 里手动跑）：
-- select * from public.oe_public_safe where oe_code = '06H103495';
--   -> oe_code | part_name | price  | margin  | fitment_count
--      （不应出现任何供应商 / 来源价 / 车型明细列）
-- select public.oe_free_query_consume('testhash@2026-12-10','testhash','2026-12-10',3);
--   -> {"allowed": true, "used": 1, "remaining": 2}
