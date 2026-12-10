import { NextResponse } from "next/server";
import { z } from "zod";

import { performLookup, verifyTurnstile } from "@/lib/oe-lookup";
import { desensitizePlatforms } from "@/lib/desensitize";

// Cloudflare Pages（next-on-pages）只支持 Edge Runtime
export const runtime = "edge";

const NO_STORE = { "Cache-Control": "no-store" };

const BodySchema = z.object({
  oe_code: z.string().trim().min(3).max(32),
  /** Turnstile widget 回调返回的令牌 */
  turnstileToken: z.string().min(1).max(2048),
});

/**
 * 官网首屏 OE 免费试查（匿名）。
 *
 * 安全顺序（不可调换）：
 *   1) 校验 body
 *   2) 服务端校验 Turnstile —— 失败/未配置密钥一律拒绝（fail-closed）
 *   3) performLookup：IP 原子频控 → 脱敏视图 → 白名单字段
 */
export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { error: "bad_json", message: "请求格式错误。" },
      { status: 400, headers: NO_STORE }
    );
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "bad_input", message: "请输入有效的 OE 号并完成安全验证。" },
      { status: 422, headers: NO_STORE }
    );
  }

  // 2) Turnstile 服务端校验（fail-closed：没配密钥 / 令牌无效都进不来）
  const passed = await verifyTurnstile(parsed.data.turnstileToken, req);
  if (!passed) {
    return NextResponse.json(
      {
        error: "captcha_failed",
        message: "安全验证未通过，请刷新页面后重试。",
      },
      { status: 403, headers: NO_STORE }
    );
  }

  // 3) 频控 + 脱敏查询
  const outcome = await performLookup({ req, oeCode: parsed.data.oe_code });
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.code, message: outcome.message },
      { status: outcome.status, headers: NO_STORE }
    );
  }

  // 出口兜底：即便视图 part_name 里带了平台名，也统一成区域口径
  const data = outcome.data;
  return NextResponse.json(
    {
      ok: true,
      data: {
        oeCode: data.oeCode,
        partName: desensitizePlatforms(data.partName),
        price: data.price,
        margin: data.margin,
        fitmentCount: data.fitmentCount,
        remaining: data.remaining,
      },
    },
    { headers: NO_STORE }
  );
}
