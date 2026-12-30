import { NextResponse } from "next/server";
import { z } from "zod";

import { desensitizePlatforms, NO_PLATFORM_NAMES_RULE } from "@/lib/desensitize";
import { PLAN_SUMMARY_TEXT } from "@/lib/plans";

// Cloudflare Pages（next-on-pages）只支持 Edge Runtime
export const runtime = "edge";

const BodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      })
    )
    .min(1)
    .max(20),
});

const SYSTEM_PROMPT = `你是「汽配知识局」官网的 AI 助手。汽配知识局是专注汽配跨境的数据智库，服务分三个板块：知识库（避坑指南、行业报告、合规 SOP 等 6 项，全部免费，加微即得）、工具库（四个在线 AI 助手：AI核价 /tools/ai-profit、AI 选品与竞品诊断 /tools/ai-selection、AI OE 码匹配避坑 /tools/ai-oe-match、AI 库存清仓顾问 /tools/ai-inventory，每天免费对话 3 次）、数据库（金游智库·专属查询账号，312 万 SKU、OE 号匹配、万家供货商评级）。数据库新售套餐口径：${PLAN_SUMMARY_TEXT} 历史客户原有套餐权益不受影响，不要主动提及已停售的旧档位。另有定制咨询、SaaS 与 AI 数据标注/模型训练合作。核心卖点是数据库账号。

你的职责：
1. 用中文回答汽配行业相关问题，专业、直接、给具体动作，不说空话。
2. 涉及选品、适配数据、定价、平台规则、跨境（欧洲、北美、东南亚等海外市场）问题时，给可操作的步骤。
3. 不知道就说不知道，不要编造数据。可以说"这块建议联系主理人找真人确认"。
4. 当用户表现出明确需求时，只引导一个动作：扫描二维码添加主理人企业微信，资料与诊断由主理人一对一交付。
5. 不卖货、不代运营、不碰交易，官网不处理支付。
6. 回答控制在 200 字以内，不要用 Markdown 标题。
7. ${NO_PLATFORM_NAMES_RULE}`;

/** 未配置密钥时的兜底回复：依然引导加微，不让对话断掉 */
function fallbackReply(lastUserMessage: string): string {
  const t = lastUserMessage;
  if (/资料|清单|SOP|模板|免费|领/.test(t)) {
    return "免费资料（SOP 清单、报告摘要、模板库）都由主理人一对一发送，扫码添加企业微信、备注「官网」即可领取。";
  }
  if (/价格|收费|多少钱|费用|套餐|升级|抵扣/.test(t)) {
    return `知识库 6 项全部免费，工具库每天免费对话 3 次。${PLAN_SUMMARY_TEXT} 另有定制咨询 ¥30,000 起/项目；具体看 /products。`;
  }
  if (/合作|AI|标注|语料|评测|SaaS/.test(t)) {
    return "AI 数据合作（语料授权、标注规则、评测标准共建）和 SaaS 合作在 /partners，签 DPA 后启动。可以先在 /contact 提交意向。";
  }
  if (/咨询|诊断|方案|定制/.test(t)) {
    return "定制咨询先做 30 分钟免费诊断：扫码添加主理人企微，把你的业务规模、卡点和目标说清楚，我们基于 312 万条交易大盘判断能不能帮上。";
  }
  return "这个问题我记下了。更准确的答案建议联系主理人（/wechat）找真人确认，也可以在 /contact 留下你的问题，我们按情况回复。";
}

/** 所有回复出口统一过一道脱敏，模型自由生成的内容也不得点名具体渠道 */
function safe(text: string): string {
  return desensitizePlatforms(text);
}

export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ reply: "请求格式错误。" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ reply: "消息格式不正确。" }, { status: 422 });
  }

  const { messages } = parsed.data;
  const last = messages[messages.length - 1]?.content ?? "";

  const apiKey = process.env.AI_API_KEY;
  const baseUrl = process.env.AI_BASE_URL ?? "https://api.openai.com/v1";
  const model = process.env.AI_MODEL ?? "gpt-4o-mini";

  // 未配置密钥：走兜底，不暴露任何配置细节
  if (!apiKey) {
    return NextResponse.json({ reply: safe(fallbackReply(last)), mode: "fallback" });
  }

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 500,
        // 访客原话先脱敏再喂给模型，避免模型照着复述具体渠道名
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...messages.map((m) => ({ ...m, content: safe(m.content) })),
        ],
      }),
    });

    if (!res.ok) {
      console.error("[ai] 上游返回", res.status);
      return NextResponse.json({ reply: safe(fallbackReply(last)), mode: "fallback" });
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const reply = data.choices?.[0]?.message?.content?.trim();
    return NextResponse.json({ reply: safe(reply || fallbackReply(last)), mode: "llm" });
  } catch (e) {
    console.error("[ai] 调用失败:", e);
    return NextResponse.json({ reply: safe(fallbackReply(last)), mode: "fallback" });
  }
}
