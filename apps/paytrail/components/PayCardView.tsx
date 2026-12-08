"use client";
import { money } from "@mt/pay-rules";
import { useState } from "react";
import { getPayCard } from "@/lib/compute";
import { useStore } from "@/lib/store";
import { Money, RuleSheet, useT } from "./bits";
import { ReadingCard } from "./ReadingCard";

export function PayCardSummary() {
  const s = useStore();
  const { t } = useT();
  const card = getPayCard(s);
  const [rule, setRule] = useState<{ id: string; formula?: string; label?: string } | null>(null);
  if (!card) return <p className="empty">{t("pay.empty")}</p>;
  const lim = card.deductionLimits;
  return (
    <div className="paycard">
      <button className="paycard-main" onClick={() => setRule({ id: "wp_fixed_salary" })}>
        <span className="paycard-label">{t("pay.monthly")}</span>
        <Money value={card.fixedMonthlySalary} size="xl" />
      </button>
      <div className="paycard-grid">
        <button onClick={() => setRule({ id: "overtime_rate", formula: `1.5 x ${money(card.hourlyBasicRate)} = S$${card.overtimeHourRate.toFixed(4)}` })}>
          <span className="paycard-label">{t("pay.otHour")}</span>
          <Money value={card.overtimeHourRate} size="l" />
        </button>
        <button onClick={() => setRule({ id: "hourly_basic_rate", formula: `(12 x ${money(card.basicMonthlySalary)}) / (52 x 44)` })}>
          <span className="paycard-label">{t("pay.hourly")}</span>
          <Money value={card.hourlyBasicRate} size="m" />
        </button>
        <button onClick={() => setRule({ id: "daily_basic_rate", formula: `(12 x ${money(card.basicMonthlySalary)}) / (52 x ${card.daysPerWeek})` })}>
          <span className="paycard-label">{t("pay.day")}</span>
          <Money value={card.dailyBasicRate} size="m" />
        </button>
        <button onClick={() => setRule({ id: "pay_deadline", formula: card.payDeadlineRule })}>
          <span className="paycard-label">{t("pay.deadline")}</span>
          <span className="paycard-text">{t("pay.deadlineValue")}</span>
          <span className="paycard-sub">{t("pay.otDeadlineValue")}</span>
        </button>
      </div>
      <div className="limits">
        <div className="limits-title">{t("pay.limits")}</div>
        <button className="limit" onClick={() => setRule({ id: "total_deduction_cap" })}>
          <span>{t("pay.limitTotal")}</span>
          <Money value={lim.total} size="m" />
        </button>
        <button className="limit" onClick={() => setRule({ id: "damage_loss_cap" })}>
          <span>{t("pay.limitDamage")}</span>
          <Money value={lim.damageOrLoss} size="m" />
        </button>
        <button className="limit" onClick={() => setRule({ id: "accommodation_cap" })}>
          <span>{t("pay.limitHousing")}</span>
          <Money value={lim.accommodationAndAmenities} size="m" />
        </button>
        <button className="limit" onClick={() => setRule({ id: "advance_loan_cap" })}>
          <span>{t("pay.limitLoan")}</span>
          <Money value={lim.advanceOrLoanInstalment} size="m" />
        </button>
      </div>
      <RuleSheet ruleId={rule?.id ?? null} formula={rule?.formula} onClose={() => setRule(null)} />
    </div>
  );
}

export function PayCardView() {
  const s = useStore();
  return (
    <section className="view">
      <PayCardSummary />
      {s.docs.ipa?.fields ? <ReadingCard docType="ipa" /> : null}
    </section>
  );
}
