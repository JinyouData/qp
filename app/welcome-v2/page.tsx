import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, Search, Sparkles } from "lucide-react";

import { absoluteUrl } from "@/lib/seo";
import { BrandLogo } from "@/components/site/brand-logo";
import { WecomCtaButton } from "@/components/site/wecom-dialog";

/* ============================================================
   企微欢迎语专用落地页（v2 · 2026-12-22）

   背景：企微后台欢迎语里的网页卡片，是在「添加网页」那一刻抓取
   并固化的快照；首次抓取若失败（灰链），同一 URL 反复粘贴都会
   复用旧快照。v1（/welcome）已被抓过一次，故本版用全新路径 +
   全新 OG 图文件名，彻底断开旧快照关联，强制企微重新抓取。

   metadata 手写：og:title 必须精确等于「金游数据智库·欢迎您」，
   不能带 buildMetadata 自动追加的品牌后缀。
   ============================================================ */

const OG_IMAGE = "/og/welcome-v2-1222.png";
const OG_TITLE = "金游数据智库·欢迎您";
const OG_DESC = "312万条汽配SKU数据智库，查OE适配、毛利与供应链底价。";

export const metadata: Metadata = {
  title: "欢迎来到金游数据智库",
  description: OG_DESC,
  alternates: { canonical: absoluteUrl("/welcome-v2") },
  openGraph: {
    type: "website",
    url: absoluteUrl("/welcome-v2"),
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

export default function WelcomeV2Page() {
  return (
    <main className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-background px-5 py-14 text-center">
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
          <WecomCtaButton
            from="wecom_welcome_v2"
            subject="企微欢迎语"
            className="flex h-auto w-full items-center justify-between gap-3 rounded-2xl bg-brand-orange px-5 py-4 text-left text-white shadow-warm hover:bg-brand-orange-dark"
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
