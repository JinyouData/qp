import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, Search, Sparkles } from "lucide-react";

import { absoluteUrl } from "@/lib/seo";
import { BrandLogo } from "@/components/site/brand-logo";
import { WecomCtaButton } from "@/components/site/wecom-dialog";

/* ============================================================
   企微欢迎语专用落地页

   目的：企微欢迎语里的链接卡片常被微信对「首页 URL」的强缓存
   影响，出现灰链 / 旧摘要。本页用独立 URL + 全新 OG 图文件名，
   彻底绕开缓存，保证分享卡片稳定显示缩略图与正确文案。

   注意：metadata 手写（不走 buildMetadata），因为这里要求
   og:title 精确等于「金游数据智库·欢迎」，不能带品牌后缀。
   ============================================================ */

const OG_IMAGE = "/og/welcome-20261221.png";
const OG_TITLE = "金游数据智库·欢迎";
const OG_DESC = "312万条汽配SKU数据智库，查OE适配、毛利与供应链底价。";

export const metadata: Metadata = {
  // 浏览器标签 title 可以带站点名，但 og:title 必须短且精确
  title: "欢迎来到金游数据智库",
  description: OG_DESC,
  alternates: { canonical: absoluteUrl("/welcome") },
  openGraph: {
    type: "website",
    url: absoluteUrl("/welcome"),
    siteName: "金游数据智库",
    locale: "zh_CN",
    title: OG_TITLE,
    description: OG_DESC,
    images: [
      {
        url: absoluteUrl(OG_IMAGE),
        secureUrl: absoluteUrl(OG_IMAGE),
        type: "image/png",
        width: 1200,
        height: 630,
        alt: OG_TITLE,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: OG_TITLE,
    description: OG_DESC,
    images: [absoluteUrl(OG_IMAGE)],
  },
};

export default function WelcomePage() {
  return (
    <main className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-background px-5 py-14 text-center">
      {/* 顶部轻量氛围：两条品牌色带，不用大红大橙 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-brand-green" />
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-brand-orange-soft/50 blur-3xl" />

      <div className="relative w-full max-w-xl">
        <div className="flex justify-center">
          <BrandLogo />
        </div>

        <p className="mt-8 text-xs font-semibold tracking-[0.25em] text-brand-orange-ink">
          欢 迎 来 到
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground md:text-4xl">
          金游数据智库
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
          312 万条汽配 SKU 数据智库。查 OE 适配、看真实毛利、找供应链底价——
          数据都在，直接开查。
        </p>

        {/* 三个动作按钮 */}
        <div className="mx-auto mt-10 flex w-full max-w-sm flex-col gap-3">
          <ButtonLink
            href="/tools/ai-oe-match"
            icon={<Search className="h-4 w-4" />}
            title="查 OE 适配"
            desc="输入车型与配件，避开改款 / 接线 / 左右件错配"
          />
          <ButtonLink
            href="/reports"
            icon={<BarChart3 className="h-4 w-4" />}
            title="看高毛利情报"
            desc="按毛利区间检索，筛出黄金毛利带 SKU"
          />
          <div className="wecom-welcome-cta">
            <WecomCtaButton
              from="wecom_welcome"
              subject="企微欢迎语"
              className="flex h-auto w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left"
              label={
                <>
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="h-4 w-4" />
                    <span>
                      <span className="block text-sm font-bold">联系主理人企微</span>
                      <span className="mt-0.5 block text-[11px] font-normal opacity-80">
                        一对一交付资料与业务诊断
                      </span>
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </>
              }
            />
          </div>
        </div>

        <p className="mt-6 text-xs font-semibold text-brand-green">
          新售三档：9.9 元破冰体验包 · 99 元/月月度探索版 · 999 元/年数据智库年卡
        </p>
        <p className="mt-8 text-[11px] leading-relaxed text-muted-foreground">
          官网不处理支付、不收集表单信息；资料与诊断均由主理人在企业微信一对一交付。
        </p>
      </div>
    </main>
  );
}

function ButtonLink({
  href,
  icon,
  title,
  desc,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center justify-between gap-3 rounded-2xl border border-brand-green/15 bg-white px-5 py-4 text-left shadow-warm transition hover:border-brand-green/40 hover:shadow-md"
    >
      <span className="flex items-center gap-2.5">
        <span className="text-brand-green">{icon}</span>
        <span>
          <span className="block text-sm font-bold text-foreground">{title}</span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">{desc}</span>
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-brand-green" />
    </Link>
  );
}
