/* ============================================================
   官网首屏「OE 号免费试查」服务端数据层（Edge 兼容 · 纯 fetch）

   安全铁律：
   1) 只读 public.oe_public_safe 脱敏视图，绝不碰 products / oe_entries 主表；
      返回字段白名单，供应商 / 来源价 / 车型明细根本没有机会进入响应。
   2) Turnstile 令牌在服务端二次校验，失败一律拒绝（fail-closed）。
      前端不可信；未配置密钥时直接关闭试查，绝不「降级放行」。
   3) 频控用数据库原子 RPC（oe_free_query_consume），按 IP 哈希 + 天计数，
      Edge 多实例 / 恶意并发共享同一份额度，无法靠换节点超领。
   ============================================================ */

import { todayKey } from "@/lib/ai-tools";

export const FREE_LOOKUP_LIMIT = 3;
export const LIMIT_MESSAGE =
  "今日免费体验次数已用完，请联系主理人获取完整系统权限。";

const DB_TIMEOUT_MS = 8000;

export interface SafeLookupResult {
  oeCode: string;
  partName: string;
  /** 建议售价（仅avg/max聚合，非底价） */
  price: number;
  /** 毛利带文本 */
  margin: string;
  /** 适配车型数量（仅聚合数字，不含清单） */
  fitmentCount: number;
  remaining: number;
}

export type LookupOutcome =
  | { ok: true; data: SafeLookupResult }
  | { ok: false; status: number; code: string; message: string };

function withTimeout<T>(p: Promise<T>, ms = DB_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

/** 取出口 IP 并做不可逆 SHA-256 摘要（只存哈希，不存明文）。取不到返回 null。 */
export async function ipHash(req: Request): Promise<string | null> {
  const h = req.headers;
  const raw =
    h.get("cf-connecting-ip") ??
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "";
  if (!raw) return null;
  const salt = process.env.OE_LOOKUP_IP_SALT ?? "jinyoudata-oe-lookup-v1";
  try {
    const buf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${salt}:${raw}`)
    );
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 32);
  } catch {
    return null;
  }
}

/** 服务端校验 Turnstile 令牌，成功返回 true。任何异常/未配置都 fail-closed。 */
export async function verifyTurnstile(token: string, req: Request): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !token) return false;

  const h = req.headers;
  const remoteip =
    h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? undefined;
  const form = new URLSearchParams();
  form.append("secret", secret);
  form.append("response", token);
  if (remoteip) form.append("remoteip", remoteip);

  try {
    const res = await withTimeout(
      fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      })
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

/** 数据库是否可用（URL + service key 都齐）。 */
function dbConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

function postgrestHeaders(key: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "User-Agent": "oe-free-lookup/1.0",
    ...extra,
  };
}

/**
 * 原子扣减并判定频控。
 * - RPC 不存在（迁移未执行）时返回 null，由调用方决定 fail-closed。
 * - 拿不到 IP 时返回 null（无法可靠频控，同样 fail-closed）。
 */
async function consumeQuota(
  cfg: { url: string; key: string },
  hash: string,
  day: string
): Promise<{ allowed: boolean; used: number; remaining: number } | null> {
  const bucket = `${hash}@${day}`;
  const rpcUrl = `${cfg.url}/rest/v1/rpc/oe_free_query_consume`;
  try {
    const res = await withTimeout(
      fetch(rpcUrl, {
        method: "POST",
        headers: postgrestHeaders(cfg.key),
        body: JSON.stringify({
          p_bucket: bucket,
          p_ip_hash: hash,
          p_day: day,
          p_limit: FREE_LOOKUP_LIMIT,
        }),
      })
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      allowed?: unknown;
      used?: unknown;
      remaining?: unknown;
    };
    if (typeof data.allowed !== "boolean") return null;
    return {
      allowed: data.allowed,
      used: Number(data.used ?? 0),
      remaining: Number(data.remaining ?? 0),
    };
  } catch {
    return null;
  }
}

/** 只从脱敏视图按白名单字段读取一条。 */
async function readSafeEntry(
  cfg: { url: string; key: string },
  oeCode: string
): Promise<SafeLookupResult | null> {
  const url =
    `${cfg.url}/rest/v1/oe_public_safe` +
    `?oe_code=eq.${encodeURIComponent(oeCode)}` +
    `&select=oe_code,part_name,price,margin,fitment_count&limit=1`;
  try {
    const res = await withTimeout(
      fetch(url, { headers: postgrestHeaders(cfg.key), cache: "no-store" })
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    const row = rows[0];
    if (!row) return null;
    // 白名单映射：即使视图将来被误改，也只把这些字段带给前端。
    return {
      oeCode: String(row.oe_code ?? ""),
      partName: String(row.part_name ?? "汽配零件"),
      price: Number(row.price ?? 0),
      margin: String(row.margin ?? ""),
      fitmentCount: Number(row.fitment_count ?? 0),
      remaining: 0, // 由调用方填入频控结果
    };
  } catch {
    return null;
  }
}

/**
 * 完整查询链路：Turnstile 已由路由层校验后再进入这里。
 * 顺序：频控（先扣）→ 查脱敏视图 → 组装白名单结果。
 */
export async function performLookup(opts: {
  req: Request;
  oeCode: string;
}): Promise<LookupOutcome> {
  // OE 号格式白名单：字母数字 + 常见连字符，长度 3-32
  if (!/^[A-Za-z0-9][A-Za-z0-9\-_]{1,30}[A-Za-z0-9]$/.test(opts.oeCode)) {
    return { ok: false, status: 422, code: "bad_code", message: "OE 号格式不正确，请检查后重试。" };
  }

  const cfg = dbConfig();
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      code: "unavailable",
      message: "查询服务正在配置中，请稍后再试或联系主理人。",
    };
  }

  const hash = await ipHash(opts.req);
  // 拿不到 IP = 无法频控 = 拒绝，绝不裸奔放行
  if (!hash) {
    return {
      ok: false,
      status: 429,
      code: "limit",
      message: LIMIT_MESSAGE,
    };
  }

  const day = todayKey();
  const quota = await consumeQuota(cfg, hash, day);
  // 账本不可用（迁移未执行/网络异常）时拒绝，避免并发裸查主库
  if (!quota) {
    return {
      ok: false,
      status: 503,
      code: "quota_unavailable",
      message: "查询服务繁忙，请稍后再试。",
    };
  }
  if (!quota.allowed) {
    return { ok: false, status: 429, code: "limit", message: LIMIT_MESSAGE };
  }

  const entry = await readSafeEntry(cfg, opts.oeCode.toUpperCase());
  if (!entry) {
    return {
      ok: false,
      status: 404,
      code: "not_found",
      message: "暂未收录该 OE 号，欢迎联系主理人提交查询。",
    };
  }

  return {
    ok: true,
    data: { ...entry, remaining: quota.remaining },
  };
}
