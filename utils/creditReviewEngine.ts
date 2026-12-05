import type { FinancialData, MonthlyData, AccountType } from '../types';
import {
  isValidMonthYear,
  formatMonthYear,
  formatCurrency,
  calculateTotalBalance,
  calculateTotalLimit,
  calculateUtilization,
  calculateMonthlyIncome,
  calculateTotal,
  calculateDTI,
  calculateNetWorth,
} from './helpers';

export type ComparisonPeriodKey = '1m' | '3m' | '6m' | '1y';

export interface CreditMetricsSnapshot {
  monthYear: string;
  experian: number;
  equifax: number;
  transunion: number;
  avgFico8: number;
  bureauSpread: number;
  mortgageScore: number;
  mortgageLabel: string;
  autoFico8: number;
  creditCardFico8: number;
  cardBalance: number;
  cardLimit: number;
  cardUtilization: number;
  loanBalance: number;
  loanLimit: number;
  loanUtilization: number;
  totalDebt: number;
  totalAssets: number;
  netWorth: number;
  monthlyIncome: number;
  monthlyBills: number;
  dti: number;
  cardCount: number;
  loanCount: number;
  highUtilCards: Array<{ name: string; balance: number; limit: number; utilization: number }>;
  zeroBalanceCards: number;
}

export interface ReviewBullet {
  title: string;
  detail: string;
  metric?: string;
}

export interface CreditRecommendation {
  priority: 'High' | 'Medium' | 'Ongoing';
  title: string;
  action: string;
  expectedImpact: string;
}

export interface PeriodComparisonReview {
  key: ComparisonPeriodKey;
  label: string;
  subtitle: string;
  monthsBack: number;
  targetMonthYear: string;
  matchedMonthYear: string | null;
  matchType: 'exact' | 'nearest' | 'missing';
  anchor: CreditMetricsSnapshot;
  baseline: CreditMetricsSnapshot | null;
  deltas: {
    avgFico8: number;
    experian: number;
    equifax: number;
    transunion: number;
    mortgageScore: number;
    cardUtilization: number;
    cardBalance: number;
    cardLimit: number;
    totalDebt: number;
    dti: number;
    netWorth: number;
  } | null;
  pros: ReviewBullet[];
  cons: ReviewBullet[];
  wins: ReviewBullet[];
  losses: ReviewBullet[];
  recommendations: CreditRecommendation[];
}

export interface QuarterlyReviewSummary {
  quarterKey: string; // e.g. "2026-Q4"
  label: string; // e.g. "Q4 2026"
  rangeLabel: string; // e.g. "Oct – Dec 2026"
  year: number;
  quarter: number;
  monthsIncluded: string[]; // ascending YYYY-MM saved in this quarter
  anchorMonthYear: string; // latest saved month in this quarter
  startMonthYear: string; // earliest saved month in this quarter
  snapshot: CreditMetricsSnapshot;
  previousQuarterSnapshot: CreditMetricsSnapshot | null;
  previousQuarterLabel: string | null;
  qoqScoreDelta: number | null;
  qoqUtilizationDelta: number | null;
  qoqDebtDelta: number | null;
  qoqDtiDelta: number | null;
  standing: 'Exceptional' | 'Very Good' | 'Good' | 'Fair' | 'Building';
  summaryText: string;
  pros: ReviewBullet[];
  cons: ReviewBullet[];
  wins: ReviewBullet[];
  losses: ReviewBullet[];
  recommendations: CreditRecommendation[];
}

export function offsetMonthYear(monthYear: string, deltaMonths: number): string {
  const [y, m] = monthYear.split('-').map(Number);
  const date = new Date(y, m - 1 + deltaMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthDiff(fromMonthYear: string, toMonthYear: string): number {
  const [y1, m1] = fromMonthYear.split('-').map(Number);
  const [y2, m2] = toMonthYear.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function getQuarterInfo(monthYear: string): {
  quarterKey: string;
  label: string;
  rangeLabel: string;
  year: number;
  quarter: number;
} {
  const [year, month] = monthYear.split('-').map(Number);
  const quarter = Math.ceil(month / 3);
  const rangeMap: Record<number, string> = {
    1: `Jan – Mar ${year}`,
    2: `Apr – Jun ${year}`,
    3: `Jul – Sep ${year}`,
    4: `Oct – Dec ${year}`,
  };
  return {
    quarterKey: `${year}-Q${quarter}`,
    label: `Q${quarter} ${year}`,
    rangeLabel: rangeMap[quarter],
    year,
    quarter,
  };
}

export function getCreditStanding(avgScore: number): QuarterlyReviewSummary['standing'] {
  if (avgScore >= 800) return 'Exceptional';
  if (avgScore >= 740) return 'Very Good';
  if (avgScore >= 670) return 'Good';
  if (avgScore >= 580) return 'Fair';
  return 'Building';
}

export function extractCreditMetrics(monthYear: string, data: MonthlyData): CreditMetricsSnapshot {
  const scores = data.creditScores || ({} as MonthlyData['creditScores']);
  const experian = Number(scores.experian?.score8) || 0;
  const equifax = Number(scores.equifax?.score8) || 0;
  const transunion = Number(scores.transunion?.score8) || 0;

  const validBureauScores = [experian, equifax, transunion].filter((s) => s > 0);
  const avgFico8 =
    validBureauScores.length > 0
      ? Math.round(validBureauScores.reduce((a, b) => a + b, 0) / validBureauScores.length)
      : 0;

  const bureauSpread =
    validBureauScores.length >= 2
      ? Math.max(...validBureauScores) - Math.min(...validBureauScores)
      : 0;

  const cards = data.creditCards || [];
  const loans = data.loans || [];
  const cardBalance = calculateTotalBalance(cards);
  const cardLimit = calculateTotalLimit(cards);
  const cardUtilization = calculateUtilization(cardBalance, cardLimit);

  const loanBalance = calculateTotalBalance(loans);
  const loanLimit = calculateTotalLimit(loans);
  const loanUtilization = calculateUtilization(loanBalance, loanLimit);

  const totalDebt = cardBalance + loanBalance;
  const totalAssets = calculateTotal(data.assets || []);
  const netWorth = calculateNetWorth(data);
  const monthlyIncome = calculateMonthlyIncome(data.income?.jobs || []);
  const monthlyBills = calculateTotal(data.monthlyBills || []);
  const dti = calculateDTI(monthlyBills, monthlyIncome);

  const highUtilCards = cards
    .map((c) => ({
      name: c.name || 'Unnamed Card',
      balance: Number(c.balance) || 0,
      limit: Number(c.limit) || 0,
      utilization: calculateUtilization(Number(c.balance) || 0, Number(c.limit) || 0),
    }))
    .filter((c) => c.limit > 0 && c.utilization >= 30)
    .sort((a, b) => b.utilization - a.utilization);

  const zeroBalanceCards = cards.filter((c) => (Number(c.balance) || 0) === 0 && (Number(c.limit) || 0) > 0).length;

  return {
    monthYear,
    experian,
    equifax,
    transunion,
    avgFico8,
    bureauSpread,
    mortgageScore: Number(scores.mrCooper) || 0,
    mortgageLabel: scores.mrCooperLabel || 'Mortgage FICO',
    autoFico8: Number(scores.autoFico8) || 0,
    creditCardFico8: Number(scores.creditCardFico8) || 0,
    cardBalance,
    cardLimit,
    cardUtilization,
    loanBalance,
    loanLimit,
    loanUtilization,
    totalDebt,
    totalAssets,
    netWorth,
    monthlyIncome,
    monthlyBills,
    dti,
    cardCount: cards.length,
    loanCount: loans.length,
    highUtilCards,
    zeroBalanceCards,
  };
}

function buildProsAndCons(
  anchor: CreditMetricsSnapshot,
  accountType: AccountType = 'personal'
): { pros: ReviewBullet[]; cons: ReviewBullet[] } {
  const pros: ReviewBullet[] = [];
  const cons: ReviewBullet[] = [];

  // Score tier evaluation
  if (anchor.avgFico8 >= 740) {
    pros.push({
      title: `${getCreditStanding(anchor.avgFico8)} Tri-Bureau FICO Standing`,
      detail: `Your ${anchor.avgFico8} average FICO 8 qualifies for prime underwriting rates on ${accountType === 'business' ? 'commercial lines and SBA facilities' : 'mortgages, auto loans, and top-tier cards'}.`,
      metric: `${anchor.avgFico8} avg`,
    });
  } else if (anchor.avgFico8 >= 670) {
    pros.push({
      title: 'Solid Prime-Range Credit Profile',
      detail: `An average FICO 8 of ${anchor.avgFico8} sits comfortably in the Good tier with clear runway toward 740+.`,
      metric: `${anchor.avgFico8} avg`,
    });
  } else if (anchor.avgFico8 > 0) {
    cons.push({
      title: 'Sub-Prime Tri-Bureau Average Score',
      detail: `Your current ${anchor.avgFico8} average FICO 8 sits below the 670 prime threshold, increasing borrowing APRs and approval friction.`,
      metric: `${anchor.avgFico8} avg`,
    });
  } else {
    cons.push({
      title: 'Bureau Scores Not Recorded',
      detail: 'Add your Experian, Equifax, and TransUnion FICO 8 scores in the Data Editor to track bureau accuracy.',
      metric: 'Missing scores',
    });
  }

  // Utilization evaluation
  if (anchor.cardLimit > 0) {
    if (anchor.cardUtilization <= 10) {
      pros.push({
        title: 'Optimal Revolving Credit Utilization',
        detail: `Using ${anchor.cardUtilization.toFixed(1)}% of ${formatCurrency(anchor.cardLimit)} in available credit maximizes the 30% FICO utilization scoring factor.`,
        metric: `${anchor.cardUtilization.toFixed(1)}%`,
      });
    } else if (anchor.cardUtilization <= 30) {
      pros.push({
        title: 'Controlled Aggregate Utilization',
        detail: `Overall card utilization (${anchor.cardUtilization.toFixed(1)}%) stays below the 30% lender caution line, though trimming below 10% unlocks peak scoring.`,
        metric: `${anchor.cardUtilization.toFixed(1)}%`,
      });
    } else {
      cons.push({
        title: 'Elevated Revolving Utilization',
        detail: `Carrying ${formatCurrency(anchor.cardBalance)} across ${formatCurrency(anchor.cardLimit)} in limits (${anchor.cardUtilization.toFixed(1)}%) weighs heavily on FICO scoring.`,
        metric: `${anchor.cardUtilization.toFixed(1)}%`,
      });
    }
  }

  // Individual card concentration
  if (anchor.highUtilCards.length > 0) {
    const topCard = anchor.highUtilCards[0];
    cons.push({
      title: `Per-Card Utilization Spike on ${topCard.name}`,
      detail: `${anchor.highUtilCards.length} ${anchor.highUtilCards.length === 1 ? 'card exceeds' : 'cards exceed'} 30% utilization, led by ${topCard.name} at ${topCard.utilization.toFixed(1)}% (${formatCurrency(topCard.balance)} / ${formatCurrency(topCard.limit)}).`,
      metric: `${topCard.utilization.toFixed(1)}%`,
    });
  } else if (anchor.cardCount > 0 && anchor.cardLimit > 0) {
    pros.push({
      title: 'Balanced Per-Card Utilization',
      detail: `All ${anchor.cardCount} tracked revolving ${anchor.cardCount === 1 ? 'account remains' : 'accounts remain'} under the 30% per-card threshold.`,
      metric: `${anchor.cardCount} clean`,
    });
  }

  // Bureau parity
  if (anchor.bureauSpread > 20) {
    cons.push({
      title: 'Wide Spread Across Credit Bureaus',
      detail: `A ${anchor.bureauSpread}-point gap separates your highest and lowest bureau scores (EX ${anchor.experian} / EQ ${anchor.equifax} / TU ${anchor.transunion}), signaling reporting discrepancies or uneven inquiries.`,
      metric: `${anchor.bureauSpread} pt spread`,
    });
  } else if (anchor.avgFico8 > 0) {
    pros.push({
      title: 'Consistent Tri-Bureau Reporting Parity',
      detail: `Experian (${anchor.experian}), Equifax (${anchor.equifax}), and TransUnion (${anchor.transunion}) align within ${anchor.bureauSpread} points.`,
      metric: `±${anchor.bureauSpread} pts`,
    });
  }

  // DTI evaluation
  if (anchor.monthlyIncome > 0) {
    if (anchor.dti <= 36) {
      pros.push({
        title: 'Healthy Debt-to-Income Capacity',
        detail: `A ${anchor.dti.toFixed(1)}% DTI ratio sits well within lender underwriting benchmarks (≤ 36%), preserving approval power for future credit.`,
        metric: `${anchor.dti.toFixed(1)}% DTI`,
      });
    } else if (anchor.dti > 43) {
      cons.push({
        title: 'Debt-to-Income Above Qualified Threshold',
        detail: `At ${anchor.dti.toFixed(1)}%, recurring obligations exceed the 43% underwriting ceiling, which can restrict mortgage or business credit approvals even with strong FICO scores.`,
        metric: `${anchor.dti.toFixed(1)}% DTI`,
      });
    } else {
      cons.push({
        title: 'Moderate DTI Compression',
        detail: `At ${anchor.dti.toFixed(1)}%, DTI sits between 36% and 43% — reducing fixed monthly obligations will improve lender cushion.`,
        metric: `${anchor.dti.toFixed(1)}% DTI`,
      });
    }
  }

  // Ensure at least 1 balanced con/pro note if profile is spotless
  if (cons.length === 0) {
    cons.push({
      title: 'Credit Depth & Vigilance Required',
      detail: 'No major structural red flags detected in saved metrics; continue monitoring statement closing dates and annual bureau reports to protect your tier.',
      metric: 'Low Risk',
    });
  }

  return { pros: pros.slice(0, 4), cons: cons.slice(0, 4) };
}

function buildWinsAndLosses(
  anchor: CreditMetricsSnapshot,
  baseline: CreditMetricsSnapshot,
  anchorRaw: MonthlyData,
  baselineRaw: MonthlyData,
  periodLabel: string
): { wins: ReviewBullet[]; losses: ReviewBullet[] } {
  const wins: ReviewBullet[] = [];
  const losses: ReviewBullet[] = [];

  const scoreDelta = anchor.avgFico8 - baseline.avgFico8;
  const utilDelta = anchor.cardUtilization - baseline.cardUtilization;
  const cardBalDelta = anchor.cardBalance - baseline.cardBalance;
  const limitDelta = anchor.cardLimit - baseline.cardLimit;
  const debtDelta = anchor.totalDebt - baseline.totalDebt;
  const dtiDelta = anchor.dti - baseline.dti;
  const netWorthDelta = anchor.netWorth - baseline.netWorth;

  // Score changes
  if (anchor.avgFico8 > 0 && baseline.avgFico8 > 0) {
    if (scoreDelta > 0) {
      wins.push({
        title: `Tri-Bureau Average FICO Gained +${scoreDelta} Points`,
        detail: `Moved from ${baseline.avgFico8} to ${anchor.avgFico8} vs. ${periodLabel} (EX ${anchor.experian - baseline.experian >= 0 ? '+' : ''}${anchor.experian - baseline.experian}, EQ ${anchor.equifax - baseline.equifax >= 0 ? '+' : ''}${anchor.equifax - baseline.equifax}, TU ${anchor.transunion - baseline.transunion >= 0 ? '+' : ''}${anchor.transunion - baseline.transunion}).`,
        metric: `+${scoreDelta} pts`,
      });
    } else if (scoreDelta < 0) {
      losses.push({
        title: `Tri-Bureau Average FICO Dipped ${scoreDelta} Points`,
        detail: `Declined from ${baseline.avgFico8} to ${anchor.avgFico8} vs. ${periodLabel}. Review recent statement balances or inquiries driving the pullback.`,
        metric: `${scoreDelta} pts`,
      });
    } else {
      wins.push({
        title: 'Held Credit Score Steady',
        detail: `Maintained a stable ${anchor.avgFico8} tri-bureau average with zero downward slippage vs. ${periodLabel}.`,
        metric: '0 pts',
      });
    }
  }

  // Utilization changes
  if (utilDelta <= -0.5) {
    wins.push({
      title: `Revolving Utilization Dropped ${Math.abs(utilDelta).toFixed(1)} pts`,
      detail: `Improved from ${baseline.cardUtilization.toFixed(1)}% down to ${anchor.cardUtilization.toFixed(1)}% over this window.`,
      metric: `${utilDelta.toFixed(1)}%`,
    });
  } else if (utilDelta >= 1.0) {
    losses.push({
      title: `Revolving Utilization Climbed +${utilDelta.toFixed(1)} pts`,
      detail: `Increased from ${baseline.cardUtilization.toFixed(1)}% to ${anchor.cardUtilization.toFixed(1)}%, adding pressure to your credit score.`,
      metric: `+${utilDelta.toFixed(1)}%`,
    });
  }

  // Revolving card balance & limit shifts
  if (cardBalDelta < -50) {
    wins.push({
      title: `Paid Down ${formatCurrency(Math.abs(cardBalDelta))} in Card Debt`,
      detail: `Revolving balances fell from ${formatCurrency(baseline.cardBalance)} to ${formatCurrency(anchor.cardBalance)}.`,
      metric: `-${formatCurrency(Math.abs(cardBalDelta))}`,
    });
  } else if (cardBalDelta > 100) {
    losses.push({
      title: `Card Balances Grew by ${formatCurrency(cardBalDelta)}`,
      detail: `Revolving balances rose from ${formatCurrency(baseline.cardBalance)} to ${formatCurrency(anchor.cardBalance)}.`,
      metric: `+${formatCurrency(cardBalDelta)}`,
    });
  }

  if (limitDelta > 0) {
    wins.push({
      title: `Expanded Available Credit by ${formatCurrency(limitDelta)}`,
      detail: `Total revolving limits grew from ${formatCurrency(baseline.cardLimit)} to ${formatCurrency(anchor.cardLimit)}, strengthening utilization cushion.`,
      metric: `+${formatCurrency(limitDelta)}`,
    });
  } else if (limitDelta < 0) {
    losses.push({
      title: `Total Credit Limit Reduced by ${formatCurrency(Math.abs(limitDelta))}`,
      detail: `Available credit lines contracted from ${formatCurrency(baseline.cardLimit)} to ${formatCurrency(anchor.cardLimit)}, raising sensitivity to statement balances.`,
      metric: `-${formatCurrency(Math.abs(limitDelta))}`,
    });
  }

  // Individual card biggest payoff or spike
  const baselineCardMap = new Map<string, number>();
  (baselineRaw.creditCards || []).forEach((c) => {
    baselineCardMap.set((c.name || '').trim().toLowerCase(), Number(c.balance) || 0);
  });

  let biggestPayoff: { name: string; diff: number } | null = null;
  let biggestSpike: { name: string; diff: number } | null = null;
  (anchorRaw.creditCards || []).forEach((c) => {
    const key = (c.name || '').trim().toLowerCase();
    if (baselineCardMap.has(key)) {
      const diff = (Number(c.balance) || 0) - (baselineCardMap.get(key) || 0);
      if (diff < -100 && (!biggestPayoff || diff < biggestPayoff.diff)) {
        biggestPayoff = { name: c.name, diff };
      }
      if (diff > 150 && (!biggestSpike || diff > biggestSpike.diff)) {
        biggestSpike = { name: c.name, diff };
      }
    }
  });

  if (biggestPayoff && wins.length < 4) {
    const bp = biggestPayoff as { name: string; diff: number };
    wins.push({
      title: `Top Card Paydown: ${bp.name}`,
      detail: `Reduced balance on ${bp.name} by ${formatCurrency(Math.abs(bp.diff))} compared to ${periodLabel}.`,
      metric: `-${formatCurrency(Math.abs(bp.diff))}`,
    });
  }

  if (biggestSpike && losses.length < 4) {
    const bs = biggestSpike as { name: string; diff: number };
    losses.push({
      title: `Balance Increase on ${bs.name}`,
      detail: `${bs.name} balance climbed by ${formatCurrency(bs.diff)} over this comparison period.`,
      metric: `+${formatCurrency(bs.diff)}`,
    });
  }

  // Total Debt & DTI
  if (debtDelta < -250 && wins.length < 4) {
    wins.push({
      title: `Reduced Overall Debt Footprint by ${formatCurrency(Math.abs(debtDelta))}`,
      detail: `Combined credit card and loan liabilities dropped to ${formatCurrency(anchor.totalDebt)}.`,
      metric: `-${formatCurrency(Math.abs(debtDelta))}`,
    });
  } else if (debtDelta > 500 && losses.length < 4) {
    losses.push({
      title: `Total Debt Increased by ${formatCurrency(debtDelta)}`,
      detail: `Combined liabilities rose from ${formatCurrency(baseline.totalDebt)} to ${formatCurrency(anchor.totalDebt)}.`,
      metric: `+${formatCurrency(debtDelta)}`,
    });
  }

  if (dtiDelta >= 1.5 && losses.length < 4) {
    losses.push({
      title: `DTI Ratio Widened by +${dtiDelta.toFixed(1)} pts`,
      detail: `Moved from ${baseline.dti.toFixed(1)}% to ${anchor.dti.toFixed(1)}%, tightening monthly debt service headroom.`,
      metric: `+${dtiDelta.toFixed(1)}%`,
    });
  } else if (dtiDelta <= -1.5 && wins.length < 4) {
    wins.push({
      title: `Improved DTI Ratio by ${Math.abs(dtiDelta).toFixed(1)} pts`,
      detail: `Debt-to-income improved from ${baseline.dti.toFixed(1)}% down to ${anchor.dti.toFixed(1)}%.`,
      metric: `${dtiDelta.toFixed(1)}%`,
    });
  }

  if (netWorthDelta > 500 && wins.length < 4) {
    wins.push({
      title: `Net Worth Strengthened by ${formatCurrency(netWorthDelta)}`,
      detail: `Balance sheet equity rose from ${formatCurrency(baseline.netWorth)} to ${formatCurrency(anchor.netWorth)}.`,
      metric: `+${formatCurrency(netWorthDelta)}`,
    });
  } else if (netWorthDelta < -500 && losses.length < 4) {
    losses.push({
      title: `Net Worth Pulled Back by ${formatCurrency(Math.abs(netWorthDelta))}`,
      detail: `Balance sheet equity shifted from ${formatCurrency(baseline.netWorth)} to ${formatCurrency(anchor.netWorth)}.`,
      metric: `-${formatCurrency(Math.abs(netWorthDelta))}`,
    });
  }

  if (wins.length === 0) {
    wins.push({
      title: 'Profile Stability Maintained',
      detail: `Credit accounts remained active and tracked consistently across ${periodLabel}.`,
      metric: 'Stable',
    });
  }

  if (losses.length === 0) {
    losses.push({
      title: 'No Negative Credit Regressions',
      detail: `No score drops, utilization spikes, or balance escalations were recorded vs. ${periodLabel}.`,
      metric: '0 regressions',
    });
  }

  return { wins: wins.slice(0, 4), losses: losses.slice(0, 4) };
}

function buildRecommendations(
  anchor: CreditMetricsSnapshot,
  deltas: PeriodComparisonReview['deltas'],
  accountType: AccountType = 'personal'
): CreditRecommendation[] {
  const recs: CreditRecommendation[] = [];

  // 1. High per-card utilization payoff with exact dollar math
  if (anchor.highUtilCards.length > 0) {
    const top = anchor.highUtilCards[0];
    const targetBalance30 = Math.floor(top.limit * 0.29);
    const paydownNeeded = Math.max(0, Math.ceil(top.balance - targetBalance30));
    recs.push({
      priority: 'High',
      title: `Pay Down ${top.name} Below 30% Utilization`,
      action: `Apply ${formatCurrency(paydownNeeded)} toward ${top.name} before its statement closing date to bring utilization from ${top.utilization.toFixed(1)}% down under 29%.`,
      expectedImpact: 'Often lifts FICO 8 scores 15–35 points within one billing cycle.',
    });
  } else if (anchor.cardLimit > 0 && anchor.cardUtilization > 10) {
    const targetBalance9 = Math.floor(anchor.cardLimit * 0.09);
    const paydownNeeded = Math.max(0, Math.ceil(anchor.cardBalance - targetBalance9));
    recs.push({
      priority: 'High',
      title: 'Optimize Aggregate Utilization Under 10%',
      action: `Reduce combined card balances by ${formatCurrency(paydownNeeded)} (or make a mid-cycle payment 3 days before statement cut) to move utilization from ${anchor.cardUtilization.toFixed(1)}% into the sub-10% tier.`,
      expectedImpact: 'Unlocks top-tier utilization scoring (+10–25 points typical).',
    });
  }

  // 2. Bureau divergence audit
  if (anchor.bureauSpread > 20) {
    const lowestBureau = [
      { name: 'Experian', val: anchor.experian },
      { name: 'Equifax', val: anchor.equifax },
      { name: 'TransUnion', val: anchor.transunion },
    ]
      .filter((b) => b.val > 0)
      .sort((a, b) => a.val - b.val)[0];

    if (lowestBureau) {
      recs.push({
        priority: 'High',
        title: `Audit ${lowestBureau.name} Report for Discrepancies`,
        action: `${lowestBureau.name} (${lowestBureau.val}) trails your highest bureau by ${anchor.bureauSpread} points. Pull your free report to dispute stale balances, duplicate accounts, or erroneous lates.`,
        expectedImpact: `Aligning ${lowestBureau.name} with your other bureaus improves mortgage middle-score pricing.`,
      });
    }
  }

  // 3. Soft-pull Credit Limit Increase strategy
  if (anchor.avgFico8 >= 690 && anchor.cardLimit > 0 && (!deltas || deltas.cardLimit <= 0)) {
    recs.push({
      priority: 'Medium',
      title: 'Request Soft-Pull Credit Limit Increases (CLIs)',
      action: `With a ${anchor.avgFico8} average FICO and flat limits (${formatCurrency(anchor.cardLimit)}), request soft-pull limit reviews on your oldest ${accountType === 'business' ? 'business ' : ''}cards every 6 months.`,
      expectedImpact: 'Lowers utilization ratio permanently without requiring additional cash outlay.',
    });
  }

  // 4. DTI optimization if elevated
  if (anchor.dti > 36) {
    recs.push({
      priority: anchor.dti > 43 ? 'High' : 'Medium',
      title: 'Compress Monthly Debt-to-Income Ratio Below 36%',
      action: `At ${anchor.dti.toFixed(1)}% DTI, prioritize paying off the highest monthly-payment small loan or recurring obligation before applying for new financing.`,
      expectedImpact: 'Strengthens underwriting approval odds for prime mortgages and credit lines.',
    });
  }

  // 5. AZEO & Statement Timing when profile is already strong
  if (recs.length < 3) {
    recs.push({
      priority: 'Ongoing',
      title: 'Use Statement-Date Paydowns (AZEO Method)',
      action: 'Keep all cards at $0 on statement close except one primary card reporting 1%–5% of its limit, then pay in full by the due date to avoid interest.',
      expectedImpact: 'Signals active responsible usage while keeping reported utilization near peak efficiency.',
    });
  }

  if (recs.length < 3) {
    recs.push({
      priority: 'Ongoing',
      title: 'Protect Average Age of Accounts & Limit Hard Inquiries',
      action: 'Keep your oldest no-annual-fee revolving lines open with a small recurring charge on autopay, and space new credit applications at least 6 months apart.',
      expectedImpact: 'Preserves the 15% length-of-credit-history and 10% new-credit scoring pillars.',
    });
  }

  return recs.slice(0, 4);
}

/**
 * Finds the best saved baseline month for a target offset (1m, 3m, 6m, 1y).
 * Prefers exact match; allows a tight tolerance for 3m/6m/1y if exact month wasn't logged,
 * while never matching the anchor month itself.
 */
function findBaselineMonth(
  sortedAscMonths: string[],
  anchorMonthYear: string,
  monthsBack: number
): { matchedMonthYear: string | null; targetMonthYear: string; matchType: 'exact' | 'nearest' | 'missing' } {
  const targetMonthYear = offsetMonthYear(anchorMonthYear, -monthsBack);
  if (sortedAscMonths.includes(targetMonthYear)) {
    return { matchedMonthYear: targetMonthYear, targetMonthYear, matchType: 'exact' };
  }

  // Tolerance window based on horizon
  const maxTolerance = monthsBack === 1 ? 0 : monthsBack === 3 ? 1 : monthsBack === 6 ? 1 : 2;
  if (maxTolerance === 0) {
    return { matchedMonthYear: null, targetMonthYear, matchType: 'missing' };
  }

  const candidates = sortedAscMonths
    .filter((m) => m < anchorMonthYear)
    .map((m) => ({
      monthYear: m,
      distance: Math.abs(monthDiff(m, targetMonthYear)),
    }))
    .filter((c) => c.distance <= maxTolerance)
    .sort((a, b) => a.distance - b.distance);

  if (candidates.length > 0) {
    return { matchedMonthYear: candidates[0].monthYear, targetMonthYear, matchType: 'nearest' };
  }

  return { matchedMonthYear: null, targetMonthYear, matchType: 'missing' };
}

export function buildPeriodComparisons(
  allData: FinancialData,
  anchorMonthYear: string,
  accountType: AccountType = 'personal'
): PeriodComparisonReview[] {
  const savedMonthsAsc = Object.keys(allData).filter(isValidMonthYear).sort();
  const anchorRaw = allData[anchorMonthYear];
  if (!anchorRaw) return [];

  const anchorSnap = extractCreditMetrics(anchorMonthYear, anchorRaw);

  const configs: Array<{ key: ComparisonPeriodKey; label: string; subtitle: string; monthsBack: number }> = [
    { key: '1m', label: 'Previous Month', subtitle: 'Month-over-Month Credit Momentum', monthsBack: 1 },
    { key: '3m', label: 'Previous 3 Months', subtitle: 'Quarterly Credit Trajectory', monthsBack: 3 },
    { key: '6m', label: 'Previous 6 Months', subtitle: 'Semi-Annual Credit Performance', monthsBack: 6 },
    { key: '1y', label: 'Previous Year', subtitle: 'Year-over-Year Credit Evolution', monthsBack: 12 },
  ];

  return configs.map((cfg) => {
    const { matchedMonthYear, targetMonthYear, matchType } = findBaselineMonth(
      savedMonthsAsc,
      anchorMonthYear,
      cfg.monthsBack
    );

    const { pros, cons } = buildProsAndCons(anchorSnap, accountType);

    if (!matchedMonthYear || !allData[matchedMonthYear]) {
      return {
        key: cfg.key,
        label: cfg.label,
        subtitle: cfg.subtitle,
        monthsBack: cfg.monthsBack,
        targetMonthYear,
        matchedMonthYear: null,
        matchType: 'missing',
        anchor: anchorSnap,
        baseline: null,
        deltas: null,
        pros,
        cons,
        wins: [],
        losses: [],
        recommendations: buildRecommendations(anchorSnap, null, accountType),
      };
    }

    const baselineRaw = allData[matchedMonthYear];
    const baselineSnap = extractCreditMetrics(matchedMonthYear, baselineRaw);

    const deltas = {
      avgFico8: anchorSnap.avgFico8 - baselineSnap.avgFico8,
      experian: anchorSnap.experian - baselineSnap.experian,
      equifax: anchorSnap.equifax - baselineSnap.equifax,
      transunion: anchorSnap.transunion - baselineSnap.transunion,
      mortgageScore: anchorSnap.mortgageScore - baselineSnap.mortgageScore,
      cardUtilization: anchorSnap.cardUtilization - baselineSnap.cardUtilization,
      cardBalance: anchorSnap.cardBalance - baselineSnap.cardBalance,
      cardLimit: anchorSnap.cardLimit - baselineSnap.cardLimit,
      totalDebt: anchorSnap.totalDebt - baselineSnap.totalDebt,
      dti: anchorSnap.dti - baselineSnap.dti,
      netWorth: anchorSnap.netWorth - baselineSnap.netWorth,
    };

    const { wins, losses } = buildWinsAndLosses(
      anchorSnap,
      baselineSnap,
      anchorRaw,
      baselineRaw,
      formatMonthYear(matchedMonthYear, 'short')
    );

    const recommendations = buildRecommendations(anchorSnap, deltas, accountType);

    return {
      key: cfg.key,
      label: cfg.label,
      subtitle: cfg.subtitle,
      monthsBack: cfg.monthsBack,
      targetMonthYear,
      matchedMonthYear,
      matchType,
      anchor: anchorSnap,
      baseline: baselineSnap,
      deltas,
      pros,
      cons,
      wins,
      losses,
      recommendations,
    };
  });
}

export function buildQuarterlyReviews(
  allData: FinancialData,
  accountType: AccountType = 'personal'
): QuarterlyReviewSummary[] {
  const savedMonthsAsc = Object.keys(allData).filter(isValidMonthYear).sort();
  if (savedMonthsAsc.length === 0) return [];

  const quarterMap = new Map<string, string[]>();
  savedMonthsAsc.forEach((m) => {
    const { quarterKey } = getQuarterInfo(m);
    const list = quarterMap.get(quarterKey) || [];
    list.push(m);
    quarterMap.set(quarterKey, list);
  });

  const sortedQuarterKeysAsc = Array.from(quarterMap.keys()).sort();

  const reviewsAsc: QuarterlyReviewSummary[] = sortedQuarterKeysAsc.map((qKey, idx) => {
    const months = quarterMap.get(qKey)!;
    const anchorMonthYear = months[months.length - 1];
    const startMonthYear = months[0];
    const qInfo = getQuarterInfo(anchorMonthYear);
    const anchorRaw = allData[anchorMonthYear];
    const snapshot = extractCreditMetrics(anchorMonthYear, anchorRaw);

    let previousQuarterSnapshot: CreditMetricsSnapshot | null = null;
    let previousQuarterLabel: string | null = null;
    let compareRaw: MonthlyData | null = null;

    if (idx > 0) {
      const prevQKey = sortedQuarterKeysAsc[idx - 1];
      const prevMonths = quarterMap.get(prevQKey)!;
      const prevEndMonth = prevMonths[prevMonths.length - 1];
      compareRaw = allData[prevEndMonth];
      previousQuarterSnapshot = extractCreditMetrics(prevEndMonth, compareRaw);
      previousQuarterLabel = getQuarterInfo(prevEndMonth).label;
    } else if (months.length >= 2) {
      // Fall back to intra-quarter progression if this is the earliest saved quarter
      compareRaw = allData[startMonthYear];
      previousQuarterSnapshot = extractCreditMetrics(startMonthYear, compareRaw);
      previousQuarterLabel = formatMonthYear(startMonthYear, 'short');
    }

    const qoqScoreDelta =
      previousQuarterSnapshot && snapshot.avgFico8 > 0 && previousQuarterSnapshot.avgFico8 > 0
        ? snapshot.avgFico8 - previousQuarterSnapshot.avgFico8
        : null;
    const qoqUtilizationDelta = previousQuarterSnapshot
      ? snapshot.cardUtilization - previousQuarterSnapshot.cardUtilization
      : null;
    const qoqDebtDelta = previousQuarterSnapshot
      ? snapshot.totalDebt - previousQuarterSnapshot.totalDebt
      : null;
    const qoqDtiDelta = previousQuarterSnapshot ? snapshot.dti - previousQuarterSnapshot.dti : null;

    const standing = getCreditStanding(snapshot.avgFico8);
    const { pros, cons } = buildProsAndCons(snapshot, accountType);

    const { wins, losses } =
      previousQuarterSnapshot && compareRaw
        ? buildWinsAndLosses(snapshot, previousQuarterSnapshot, anchorRaw, compareRaw, previousQuarterLabel || 'prior period')
        : {
            wins: [
              {
                title: 'Quarterly Baseline Established',
                detail: `Saved ${formatMonthYear(anchorMonthYear, 'short')} credit metrics as your starting benchmark for ${qInfo.label}.`,
                metric: `${snapshot.avgFico8} FICO`,
              },
            ],
            losses: [
              {
                title: 'Prior Quarter Needed for QoQ Deltas',
                detail: 'Add one additional prior or upcoming month to calculate full quarter-over-quarter score and balance shifts.',
                metric: '1 snapshot',
              },
            ],
          };

    const deltasForRecs = previousQuarterSnapshot
      ? {
          avgFico8: qoqScoreDelta || 0,
          experian: snapshot.experian - previousQuarterSnapshot.experian,
          equifax: snapshot.equifax - previousQuarterSnapshot.equifax,
          transunion: snapshot.transunion - previousQuarterSnapshot.transunion,
          mortgageScore: snapshot.mortgageScore - previousQuarterSnapshot.mortgageScore,
          cardUtilization: qoqUtilizationDelta || 0,
          cardBalance: snapshot.cardBalance - previousQuarterSnapshot.cardBalance,
          cardLimit: snapshot.cardLimit - previousQuarterSnapshot.cardLimit,
          totalDebt: qoqDebtDelta || 0,
          dti: qoqDtiDelta || 0,
          netWorth: snapshot.netWorth - previousQuarterSnapshot.netWorth,
        }
      : null;

    const recommendations = buildRecommendations(snapshot, deltasForRecs, accountType);

    const scoreSummary =
      qoqScoreDelta !== null
        ? `${qoqScoreDelta >= 0 ? 'up' : 'down'} ${Math.abs(qoqScoreDelta)} pts vs. ${previousQuarterLabel}`
        : 'baseline recorded';

    const summaryText = `${qInfo.label} closed with a ${standing.toLowerCase()} ${snapshot.avgFico8} tri-bureau average (${scoreSummary}), ${snapshot.cardUtilization.toFixed(1)}% revolving utilization across ${formatCurrency(snapshot.cardLimit)} in limits, and ${snapshot.dti.toFixed(1)}% monthly DTI.`;

    return {
      quarterKey: qInfo.quarterKey,
      label: qInfo.label,
      rangeLabel: qInfo.rangeLabel,
      year: qInfo.year,
      quarter: qInfo.quarter,
      monthsIncluded: months,
      anchorMonthYear,
      startMonthYear,
      snapshot,
      previousQuarterSnapshot,
      previousQuarterLabel,
      qoqScoreDelta,
      qoqUtilizationDelta,
      qoqDebtDelta,
      qoqDtiDelta,
      standing,
      summaryText,
      pros,
      cons,
      wins,
      losses,
      recommendations,
    };
  });

  // Return newest quarter first
  return reviewsAsc.reverse();
}
