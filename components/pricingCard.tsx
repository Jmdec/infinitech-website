"use client";

import type React from "react";
import { Check, Plus } from "lucide-react";
import { useMediaQuery } from "react-responsive";
import {
  type Currency,
  convertPrice,
  formatPrice,
  currencySymbol,
} from "@/lib/currency";

interface Plan {
  name: string;
  description?: string;
  popular: boolean;
  features: string[];
  cta: string;
  badge?: string;
  monthlyPrice?: number; // PHP
  yearlyPrice?: number; // PHP
  usdMonthlyPrice?: number; // optional fixed USD price (overrides conversion)
  usdYearlyPrice?: number; // optional fixed USD price (overrides conversion)
}

interface PricingCardProps {
  plan: Plan;
  billingPeriod: "monthly" | "yearly" | "piece";
  currency: Currency;
  /** Current USD->PHP rate to convert with. Defaults to the fixed fallback rate. */
  rate?: number;
  onAddToCart?: () => void;
  isHovered?: boolean;
  isSmall?: boolean;
}

// A feature line like "Everything in Standard, plus:" signals inherited
// features from a lower tier. These get a Plus icon + a glowing bordered
// pill instead of the regular checkmark row, so they stand out as "carried
// over from the plan below" rather than just another bullet.
const isInheritedLine = (feature: string) =>
  /^everything in/i.test(feature.trim());

const PricingCard: React.FC<PricingCardProps> = ({
  plan,
  billingPeriod,
  currency,
  rate,
  onAddToCart,
  isHovered = false,
  isSmall = false,
}) => {
  const getPrice = () => {
    const isYearly = billingPeriod === "yearly";
    const phpAmount = isYearly ? plan.yearlyPrice : plan.monthlyPrice;
    const usdOverride = isYearly ? plan.usdYearlyPrice : plan.usdMonthlyPrice;
    return convertPrice(phpAmount, usdOverride, currency, rate);
  };

  const price = getPrice();
  const symbol = currencySymbol(currency);
  const formattedPrice = formatPrice(price, currency);

  const getBillingText = () => {
    if (billingPeriod === "piece") return "/piece";
    return billingPeriod === "yearly" ? "/year" : "/month";
  };

  const isDesktopOrLaptop = useMediaQuery({
    query: "(min-width: 1000px)",
  });
  const isTabletOrMobile = useMediaQuery({ query: "(max-width: 999px)" });

  // Glow sits along the top edge of the card only — a thin bright line plus
  // a soft blurred haze behind it — rather than an all-around halo.
  // Stronger/brighter for the popular plan, quieter for the rest.
  const topGlow = (
    <>
      <span
        className={`pointer-events-none absolute -top-px left-6 w-2/5 h-[2px] rounded-full blur-[2px] ${
          plan.popular ? "bg-cyan-200" : "bg-cyan-300/80"
        }`}
      />
      <span
        className={`pointer-events-none absolute -top-6 left-6 w-1/2 h-10 rounded-full blur-2xl ${
          plan.popular ? "bg-cyan-400/60" : "bg-cyan-400/35"
        }`}
      />
    </>
  );

  // Renders one feature row. Inherited-tier lines ("Everything in X, plus:")
  // get a Plus icon and a glowing bordered pill; everything else keeps the
  // normal checkmark row.
  const renderFeature = (feature: string, idx: number) => {
    if (isInheritedLine(feature)) {
      return (
        <div
          key={idx}
          className={`flex items-start rounded-lg border border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_14px_rgba(34,211,238,0.45)] ${
            isTabletOrMobile ? "gap-1.5 px-2 py-1" : "gap-2.5 px-3 py-2"
          }`}
        >
          <Plus
            className={`flex-shrink-0 mt-0.5 text-cyan-300 ${
              isTabletOrMobile ? "w-3 h-3" : "w-4 h-4"
            }`}
          />
          <span
            className={`text-cyan-100 font-semibold ${
              isTabletOrMobile
                ? "text-[11px] leading-tight"
                : "text-sm leading-relaxed"
            }`}
          >
            {feature}
          </span>
        </div>
      );
    }

    return (
      <div
        key={idx}
        className={`flex items-start ${isTabletOrMobile ? "gap-1.5" : "gap-2.5"}`}
      >
        <Check
          className={`flex-shrink-0 mt-0.5 ${
            isTabletOrMobile ? "w-3 h-3" : "w-4 h-4"
          } ${plan.popular ? "text-cyan-400" : "text-slate-400"}`}
        />
        <span
          className={`text-slate-100 ${
            isTabletOrMobile
              ? "text-[11px] leading-tight"
              : "text-sm leading-snug"
          }`}
        >
          {feature}
        </span>
      </div>
    );
  };

  // Collapsed state - show only title and price vertically (when another card is clicked)
  if (isSmall) {
    return (
      <div
        className={`relative rounded-2xl transition-all duration-500 ease-in-out
          ${
            plan.popular
              ? "bg-gradient-to-br from-slate-800 to-slate-900 border-2 border-cyan-500"
              : "bg-slate-800/50 border border-slate-700"
          }
        w-12 h-[50vh] flex items-center justify-center`}
      >
        {topGlow}
        <div className="transform -rotate-90 whitespace-nowrap text-center flex items-center gap-3">
          <h3 className="font-bold text-white text-xl">{plan.name}</h3>
          <div className="flex items-baseline gap-0.5">
            <span className="font-semibold text-white text-lg">{symbol}</span>
            <span className="font-medium text-white text-xl">
              {formattedPrice}
            </span>
          </div>
          <span className="text-slate-300 font-medium text-sm">
            {getBillingText()}
          </span>
        </div>
      </div>
    );
  }

  // Default/Normal state - show full card details
  return (
    <>
      {isTabletOrMobile && (
        // FIX: root is now `flex flex-col` so the inner wrapper can grow
        // (flex-1) and the price block can be pinned to the bottom (mt-auto).
        <div
          className={`relative flex flex-col rounded-2xl transition-all duration-300 cursor-pointer w-full ${
            plan.popular
              ? "bg-gradient-to-br from-slate-800 to-slate-900 border-2 border-cyan-500"
              : "bg-slate-800/50 border border-slate-700 hover:bg-slate-800/70"
          }`}
        >
          {topGlow}
          {plan.popular && (
            <div className="absolute -top-3 left-4 z-20">
              <span className="inline-block px-2.5 py-0.5 bg-gradient-to-r from-cyan-500 to-blue-500 text-white text-[10px] font-bold rounded-full">
                Most Popular
              </span>
            </div>
          )}

          {/* FIX: added flex-1 so this fills the card's full height */}
          <div className="p-4 flex flex-col flex-1">
            {/* Plan Header */}
            <div className="mb-3 pb-3 border-b border-slate-700">
              <h3 className="font-bold text-white text-xl leading-tight">
                {plan.name}
              </h3>
              {plan.badge && (
                <p className="text-slate-300 text-xs leading-snug mt-1">
                  {plan.badge}
                </p>
              )}
              <div className="flex items-baseline gap-1 mt-2">
                <span className="font-black text-white text-lg">{symbol}</span>
                <span className="font-black text-white text-2xl">
                  {formattedPrice}
                </span>
                <span className="text-slate-300 text-xs ml-1">
                  {getBillingText()}
                </span>
              </div>
            </div>

            {/* Features Section */}
            <div className="flex-1">
              <div
                className="grid grid-cols-1 gap-1.5"
              >
                {plan.features.map((feature, idx) =>
                  renderFeature(feature, idx),
                )}
              </div>
            </div>

            {/* Price & Button (MOBILE) — pinned to the bottom with mt-auto */}
            {/* {plan.features.length > 6 && (
              <div className="mt-3 text-center text-xs font-semibold text-cyan-300">
                {isHovered
                  ? "Show less ▲"
                  : `+${plan.features.length - 6} more ▼`}
              </div>
            )} */}
          </div>
        </div>
      )}

      {isDesktopOrLaptop && (
        <div
          className={`relative rounded-2xl transition-all duration-300 h-full flex flex-col ${
            plan.popular
              ? "bg-gradient-to-br from-slate-800 to-slate-900 border-2 border-cyan-500"
              : "bg-slate-800/50 border border-slate-700 hover:bg-slate-800/70"
          }`}
        >
          {topGlow}
          {/* Popular Badge */}
          {plan.popular && (
            <div className="absolute -top-3 left-6">
              <span className="inline-block px-3 py-1 bg-gradient-to-r from-cyan-500 to-blue-500 text-white text-xs font-bold rounded-full">
                Most Popular
              </span>
            </div>
          )}

          <div className="p-6 flex flex-col h-full">
            {/* Plan Header */}
            <div className="mb-4">
              <h3 className="text-xl font-bold text-white mb-1">{plan.name}</h3>
              {plan.badge && (
                // FIX: reserve equal height (3 lines) so the price below
                // starts at the same vertical position in every card.
                <p className="text-slate-300 text-sm leading-snug min-h-[3.75rem]">
                  {plan.badge}
                </p>
              )}
            </div>

            {/* Price */}
            <div className="mb-5 pb-5 border-b border-slate-700">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-black text-white">{symbol}</span>
                <span className="text-3xl font-black text-white">
                  {formattedPrice}
                </span>
                <span className="text-slate-300 font-medium text-sm ml-1">
                  {getBillingText()}
                </span>
              </div>
            </div>

            {/* Features List - single column, full width for readability */}
            <div className="flex flex-col gap-2.5 flex-1">
              {plan.features.map((feature, idx) => renderFeature(feature, idx))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default PricingCard;
