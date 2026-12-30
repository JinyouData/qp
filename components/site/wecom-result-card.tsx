/* eslint-disable @next/next/no-img-element */

import { WecomCtaButton } from "@/components/site/wecom-dialog";
import { WECOM } from "@/lib/brand";

/* ============================================================
   结果页企微引导卡片（OE 查询 / AI 测算结果共用）

   口径：醒目但克制。小尺寸二维码 + 一句明确备注话术 + 单一按钮；
   不跳转任何外部链接，点击只弹全站统一的主理人名片。
   ============================================================ */

/** 结果页统一话术，唯一真源；备注口径固定为 OE。 */
export const RESULT_WECOM_TEXT =
  "扫码加主理人企微，备注【OE】咨询 9.9 / 99 / 999 三档套餐与完整适配明细";

export function WecomResultCard({
  from,
  subject,
  className = "",
}: {
  /** 埋点来源，用于区分 OE 详情 / 首页试查 / AI 对话 */
  from: string;
  /** 埋点主体（OE 号 / 工具名） */
  subject: string;
  className?: string;
}) {
  return (
    <div
      className={`mt-4 flex flex-col gap-3 rounded-xl border border-brand-green/20 bg-brand-green-soft/25 p-3 sm:flex-row sm:items-center ${className}`}
    >
      <img
        src={WECOM.qr}
        alt="主理人企业微信二维码"
        width={72}
        height={72}
        className="h-[72px] w-[72px] shrink-0 rounded-lg border bg-white object-contain p-1"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-snug">完整适配明细与三档套餐</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {RESULT_WECOM_TEXT}
        </p>
      </div>
      <WecomCtaButton
        size="sm"
        label="扫码联系主理人"
        from={from}
        subject={subject}
        remark="OE"
        className="shrink-0"
      />
    </div>
  );
}
