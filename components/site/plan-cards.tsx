"use client";

import { Check, Minus, ShieldCheck } from "lucide-react";

import {
  PLANS,
  PLAN_FAIR_USE_NOTE,
  PLAN_SALE_NOTE,
  PLAN_UPGRADE_NOTE,
} from "@/lib/plans";
import { WecomCtaButton } from "./wecom-dialog";

/* ============================================================
   数据智库三档套餐价格卡片（9.9 / 99 / 999）

   全站统一消费 lib/plans.ts：服务目录、产品详情、报告页、FAQ 共用
   同一套价格、权益边界与升级规则。点击按钮只弹主理人企微名片，
   不跳转、不接支付，沿用全站唯一转化收口。
   ============================================================ */

export function PlanCards({
  from = "plan-cards",
  showNotes = true,
  className = "",
}: {
  /** 埋点来源前缀，便于区分服务目录 / 详情页 / FAQ */
  from?: string;
  showNotes?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="grid gap-3 md:grid-cols-3">
        {PLANS.map((plan) => (
          <article
            key={plan.id}
            className={`flex h-full flex-col rounded-2xl border bg-card p-5 ${
              plan.featured
                ? "border-2 border-brand-green shadow-warm"
                : "border-border/80"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold leading-snug">{plan.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {plan.tagline}
                </p>
              </div>
              {plan.featured && (
                <span className="shrink-0 rounded-full bg-brand-orange px-2.5 py-0.5 text-[10px] font-bold text-white">
                  主推
                </span>
              )}
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="text-3xl font-bold tracking-tight text-brand-red">
                {plan.price}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                {plan.unit}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">{plan.audience}</p>

            <ul className="mt-4 space-y-2 border-t border-dashed pt-4">
              {plan.includes.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs leading-relaxed">
                  <Check
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-green"
                    strokeWidth={2.2}
                  />
                  <span>{item}</span>
                </li>
              ))}
              {plan.limits.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"
                >
                  <Minus
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/60"
                    strokeWidth={2}
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-auto pt-5">
              <WecomCtaButton
                variant={plan.featured ? "orange" : "outline"}
                size="sm"
                label={plan.cta}
                from={`${from}:${plan.id}`}
                subject={plan.subject}
                className="w-full whitespace-normal text-center"
              />
            </div>
          </article>
        ))}
      </div>

      {showNotes && (
        <div className="mt-4 space-y-2 rounded-xl border border-brand-green/15 bg-brand-green-soft/40 p-4 text-xs leading-relaxed text-foreground/85">
          <p className="flex items-start gap-2 font-semibold text-brand-green">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span>{PLAN_UPGRADE_NOTE}</span>
          </p>
          <p>{PLAN_FAIR_USE_NOTE}</p>
          <p className="text-muted-foreground">{PLAN_SALE_NOTE}</p>
        </div>
      )}
    </div>
  );
}
