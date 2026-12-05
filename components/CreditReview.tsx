import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { FinancialData, AccountType } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { formatCurrency, formatMonthYear, isValidMonthYear } from '../utils/helpers';
import {
  buildQuarterlyReviews,
  buildPeriodComparisons,
  extractCreditMetrics,
  type ComparisonPeriodKey,
  type PeriodComparisonReview,
  type QuarterlyReviewSummary,
  type ReviewBullet,
  type CreditRecommendation,
} from '../utils/creditReviewEngine';
import {
  FeatureShieldIcon,
  SparklesIcon,
  EditIcon,
  DownloadIcon,
  PrinterIcon,
} from './ui/Icons';
import {
  exportCreditReviewToPDF,
  printCreditReviewReport,
} from '../utils/creditReviewPdf';

interface CreditReviewProps {
  allData: FinancialData;
  currentMonthYear: string;
  accountType?: AccountType;
  businessName?: string;
  userEmail?: string;
  displayName?: string;
  onEditMonth: (monthYear: string) => void;
  onOpenMembership: () => void;
}

type FilterView = 'all' | ComparisonPeriodKey;

const formatSignedNumber = (val: number, suffix = ''): string => {
  if (val === 0) return `0${suffix}`;
  return `${val > 0 ? '+' : ''}${val}${suffix}`;
};

const formatSignedPercent = (val: number): string => {
  if (Math.abs(val) < 0.05) return '0.0%';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}%`;
};

const formatSignedCurrency = (val: number): string => {
  if (Math.abs(val) < 0.01) return '$0.00';
  return `${val > 0 ? '+' : '-'}${formatCurrency(Math.abs(val))}`;
};

const DeltaLabel: React.FC<{
  value: number;
  formatted: string;
  higherIsBetter: boolean;
}> = ({ value, formatted, higherIsBetter }) => {
  const isNeutral = Math.abs(value) < 0.05;
  const isGood = !isNeutral && (higherIsBetter ? value > 0 : value < 0);
  const colorClass = isNeutral
    ? 'text-gray-500 dark:text-gray-400'
    : isGood
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-rose-700 dark:text-rose-400';

  const directionWord = isNeutral ? 'Flat' : value > 0 ? 'Up' : 'Down';

  return (
    <span className={`font-mono tabular-nums text-xs font-semibold ${colorClass}`}>
      {formatted} <span className="font-sans font-normal opacity-75">({directionWord})</span>
    </span>
  );
};

const BulletColumn: React.FC<{
  heading: string;
  tone: 'positive' | 'negative';
  items: ReviewBullet[];
  emptyMessage: string;
}> = ({ heading, tone, items, emptyMessage }) => {
  const headingColor =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-rose-700 dark:text-rose-400';
  const metricColor =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-rose-700 dark:text-rose-400';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-gray-200 dark:border-gray-700">
        <h4 className={`text-sm font-semibold ${headingColor}`}>{heading}</h4>
        <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400 py-2">{emptyMessage}</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
          {items.map((item, i) => (
            <li key={i} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {item.title}
                </p>
                {item.metric && (
                  <span className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${metricColor}`}>
                    {item.metric}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                {item.detail}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const RecommendationsBlock: React.FC<{
  recommendations: CreditRecommendation[];
}> = ({ recommendations }) => (
  <div className="pt-5 border-t border-gray-200 dark:border-gray-700">
    <div className="flex items-baseline justify-between mb-3">
      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        Recommendations for Future Credit Performance
      </h4>
      <span className="text-xs text-gray-500 dark:text-gray-400">
        Based on your saved balances &amp; bureau scores
      </span>
    </div>
    <ol className="divide-y divide-gray-100 dark:divide-gray-700/60">
      {recommendations.map((rec, idx) => {
        const priorityColor =
          rec.priority === 'High'
            ? 'text-rose-700 dark:text-rose-400'
            : rec.priority === 'Medium'
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-blue-700 dark:text-blue-400';

        return (
          <li key={idx} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-xs font-mono tabular-nums font-semibold text-gray-400 dark:text-gray-500">
                  0{idx + 1}.
                </span>
                <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {rec.title}
                </span>
                <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
                <span className={`text-xs font-semibold ${priorityColor}`}>
                  {rec.priority} priority
                </span>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed pl-6">
                {rec.action}
              </p>
            </div>
            <div className="sm:text-right pl-6 sm:pl-0 shrink-0 sm:max-w-[230px]">
              <span className="text-xs text-gray-500 dark:text-gray-400 block">Expected impact</span>
              <span className="text-xs font-medium text-gray-800 dark:text-gray-200">
                {rec.expectedImpact}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  </div>
);

const PeriodComparisonSection: React.FC<{
  indexNumber: string;
  comparison: PeriodComparisonReview;
  onEditMonth: (monthYear: string) => void;
}> = ({ indexNumber, comparison, onEditMonth }) => {
  const { anchor, baseline, deltas } = comparison;

  return (
    <section
      aria-labelledby={`comparison-heading-${comparison.key}`}
      className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 space-y-6"
    >
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-gray-200 dark:border-gray-700">
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mb-1">
            <span>{comparison.subtitle}</span>
            <span aria-hidden="true">·</span>
            <span>
              {comparison.matchType === 'exact' && comparison.matchedMonthYear
                ? `${formatMonthYear(comparison.matchedMonthYear, 'short')} to ${formatMonthYear(anchor.monthYear, 'short')}`
                : comparison.matchType === 'nearest' && comparison.matchedMonthYear
                  ? `Nearest saved: ${formatMonthYear(comparison.matchedMonthYear, 'short')} to ${formatMonthYear(anchor.monthYear, 'short')}`
                  : `Target baseline: ${formatMonthYear(comparison.targetMonthYear, 'short')}`}
            </span>
          </div>
          <h3
            id={`comparison-heading-${comparison.key}`}
            className="text-xl font-bold text-gray-900 dark:text-gray-100"
          >
            {indexNumber}. {comparison.label}
          </h3>
        </div>

        {deltas && baseline ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
            <div>
              <span className="text-gray-500 dark:text-gray-400 mr-1.5">Avg FICO 8:</span>
              <DeltaLabel
                value={deltas.avgFico8}
                formatted={formatSignedNumber(deltas.avgFico8, ' pts')}
                higherIsBetter={true}
              />
            </div>
            <div>
              <span className="text-gray-500 dark:text-gray-400 mr-1.5">Utilization:</span>
              <DeltaLabel
                value={deltas.cardUtilization}
                formatted={formatSignedPercent(deltas.cardUtilization)}
                higherIsBetter={false}
              />
            </div>
            <div>
              <span className="text-gray-500 dark:text-gray-400 mr-1.5">Card Debt:</span>
              <DeltaLabel
                value={deltas.cardBalance}
                formatted={formatSignedCurrency(deltas.cardBalance)}
                higherIsBetter={false}
              />
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEditMonth(comparison.targetMonthYear)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-primary hover:bg-brand-secondary rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
          >
            <EditIcon className="w-3.5 h-3.5" />
            <span>Add {formatMonthYear(comparison.targetMonthYear, 'short')} Data</span>
          </button>
        )}
      </div>

      {/* Metrics Comparison Table or Missing Baseline Notice */}
      {baseline && deltas ? (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
            <thead>
              <tr className="text-xs text-gray-500 dark:text-gray-400">
                <th scope="col" className="py-2.5 pr-4 text-left font-semibold">Credit Metric</th>
                <th scope="col" className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">
                  {formatMonthYear(baseline.monthYear, 'short')}
                </th>
                <th scope="col" className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">
                  {formatMonthYear(anchor.monthYear, 'short')}
                </th>
                <th scope="col" className="py-2.5 pl-4 text-right font-semibold whitespace-nowrap">
                  Period Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
              <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                  Tri-Bureau Average FICO 8
                  <span className="block text-xs font-normal text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                    EX {anchor.experian} · EQ {anchor.equifax} · TU {anchor.transunion}
                  </span>
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                  {baseline.avgFico8 || '—'}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                  {anchor.avgFico8 || '—'}
                </td>
                <td className="py-2.5 pl-4 text-right">
                  <DeltaLabel
                    value={deltas.avgFico8}
                    formatted={formatSignedNumber(deltas.avgFico8, ' pts')}
                    higherIsBetter={true}
                  />
                </td>
              </tr>

              {(anchor.mortgageScore > 0 || baseline.mortgageScore > 0) && (
                <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                  <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                    {anchor.mortgageLabel}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                    {baseline.mortgageScore || '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {anchor.mortgageScore || '—'}
                  </td>
                  <td className="py-2.5 pl-4 text-right">
                    <DeltaLabel
                      value={deltas.mortgageScore}
                      formatted={formatSignedNumber(deltas.mortgageScore, ' pts')}
                      higherIsBetter={true}
                    />
                  </td>
                </tr>
              )}

              <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                  Revolving Credit Utilization
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                  {baseline.cardUtilization.toFixed(1)}%
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                  {anchor.cardUtilization.toFixed(1)}%
                </td>
                <td className="py-2.5 pl-4 text-right">
                  <DeltaLabel
                    value={deltas.cardUtilization}
                    formatted={formatSignedPercent(deltas.cardUtilization)}
                    higherIsBetter={false}
                  />
                </td>
              </tr>

              <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                  Credit Card Balance / Total Limits
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                  {formatCurrency(baseline.cardBalance)} / {formatCurrency(baseline.cardLimit)}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                  {formatCurrency(anchor.cardBalance)} / {formatCurrency(anchor.cardLimit)}
                </td>
                <td className="py-2.5 pl-4 text-right">
                  <DeltaLabel
                    value={deltas.cardBalance}
                    formatted={formatSignedCurrency(deltas.cardBalance)}
                    higherIsBetter={false}
                  />
                </td>
              </tr>

              <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                  Total Debt (Cards + Loans)
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                  {formatCurrency(baseline.totalDebt)}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                  {formatCurrency(anchor.totalDebt)}
                </td>
                <td className="py-2.5 pl-4 text-right">
                  <DeltaLabel
                    value={deltas.totalDebt}
                    formatted={formatSignedCurrency(deltas.totalDebt)}
                    higherIsBetter={false}
                  />
                </td>
              </tr>

              <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-gray-100">
                  Debt-to-Income (DTI) Ratio
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                  {baseline.dti.toFixed(1)}%
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                  {anchor.dti.toFixed(1)}%
                </td>
                <td className="py-2.5 pl-4 text-right">
                  <DeltaLabel
                    value={deltas.dti}
                    formatted={formatSignedPercent(deltas.dti)}
                    higherIsBetter={false}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-6 px-5 bg-gray-50 dark:bg-gray-900/50 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              No saved baseline found for {comparison.label.toLowerCase()} ({formatMonthYear(comparison.targetMonthYear, 'long')})
            </p>
            <p className="text-xs text-gray-600 dark:text-gray-400 max-w-2xl">
              Save credit scores and account balances for {formatMonthYear(comparison.targetMonthYear, 'long')} to unlock full period-over-period Wins &amp; Losses and score deltas for this horizon. Your current profile Pros, Cons, and Recommendations are shown below.
            </p>
          </div>
        </div>
      )}

      {/* Wins & Losses (when comparison baseline exists) */}
      {baseline && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
          <BulletColumn
            heading="Wins"
            tone="positive"
            items={comparison.wins}
            emptyMessage="No measurable credit gains recorded in this window."
          />
          <BulletColumn
            heading="Losses"
            tone="negative"
            items={comparison.losses}
            emptyMessage="No negative regressions recorded in this window."
          />
        </div>
      )}

      {/* Pros & Cons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-5 border-t border-gray-200 dark:border-gray-700">
        <BulletColumn
          heading="Pros"
          tone="positive"
          items={comparison.pros}
          emptyMessage="Add credit scores and revolving limits to identify profile strengths."
        />
        <BulletColumn
          heading="Cons"
          tone="negative"
          items={comparison.cons}
          emptyMessage="No structural credit weaknesses detected."
        />
      </div>

      {/* Recommendations */}
      <RecommendationsBlock recommendations={comparison.recommendations} />
    </section>
  );
};

const CreditReview: React.FC<CreditReviewProps> = ({
  allData,
  currentMonthYear,
  accountType = 'personal',
  businessName,
  userEmail,
  displayName,
  onEditMonth,
  onOpenMembership,
}) => {
  const { user, isPremium } = useAuth();
  const [selectedQuarterKey, setSelectedQuarterKey] = useState<string>('');
  const [selectedAnchorMonth, setSelectedAnchorMonth] = useState<string>('');
  const [activeFilter, setActiveFilter] = useState<FilterView>('all');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const savedMonthsAsc = useMemo(
    () => Object.keys(allData).filter(isValidMonthYear).sort(),
    [allData]
  );

  const quarterlyReviews = useMemo(
    () => buildQuarterlyReviews(allData, accountType),
    [allData, accountType]
  );

  // Sync default selected quarter when saved data or currentMonthYear changes
  useEffect(() => {
    if (quarterlyReviews.length === 0) return;

    const matchingCurrent = quarterlyReviews.find((q) =>
      q.monthsIncluded.includes(currentMonthYear)
    );
    const chosenQuarter = matchingCurrent || quarterlyReviews[0];

    setSelectedQuarterKey((prev) =>
      quarterlyReviews.some((q) => q.quarterKey === prev) ? prev : chosenQuarter.quarterKey
    );
  }, [quarterlyReviews, currentMonthYear]);

  const activeQuarter: QuarterlyReviewSummary | null = useMemo(() => {
    if (quarterlyReviews.length === 0) return null;
    return (
      quarterlyReviews.find((q) => q.quarterKey === selectedQuarterKey) || quarterlyReviews[0]
    );
  }, [quarterlyReviews, selectedQuarterKey]);

  // Keep selectedAnchorMonth synced to activeQuarter
  useEffect(() => {
    if (!activeQuarter) {
      setSelectedAnchorMonth('');
      return;
    }
    if (!activeQuarter.monthsIncluded.includes(selectedAnchorMonth)) {
      setSelectedAnchorMonth(activeQuarter.anchorMonthYear);
    }
  }, [activeQuarter, selectedAnchorMonth]);

  const effectiveAnchorMonth = selectedAnchorMonth || activeQuarter?.anchorMonthYear || currentMonthYear;

  const comparisons = useMemo(() => {
    if (!effectiveAnchorMonth || !allData[effectiveAnchorMonth]) return [];
    return buildPeriodComparisons(allData, effectiveAnchorMonth, accountType);
  }, [allData, effectiveAnchorMonth, accountType]);

  const visibleComparisons = useMemo(() => {
    if (activeFilter === 'all') return comparisons;
    return comparisons.filter((c) => c.key === activeFilter);
  }, [comparisons, activeFilter]);

  const trendChartData = useMemo(() => {
    return savedMonthsAsc.slice(-12).map((m) => {
      const snap = extractCreditMetrics(m, allData[m]);
      return {
        month: formatMonthYear(m, 'short'),
        avgFico8: snap.avgFico8,
        utilization: Number(snap.cardUtilization.toFixed(1)),
      };
    });
  }, [savedMonthsAsc, allData]);

  const buildExportPayload = () => {
    if (!activeQuarter) return null;
    return {
      activeQuarter,
      quarterlyReviews,
      comparisons,
      trendPoints: trendChartData,
      anchorMonthYear: effectiveAnchorMonth,
      savedMonthsCount: savedMonthsAsc.length,
      accountType,
      businessName,
      userEmail: userEmail || user?.email || undefined,
      displayName: displayName || user?.displayName || undefined,
    };
  };

  const handleSavePdf = () => {
    const payload = buildExportPayload();
    if (!payload || isExportingPdf) return;
    setIsExportingPdf(true);
    setExportMessage(null);
    // Defer one tick so the exporting state renders cleanly before jsPDF work runs
    setTimeout(() => {
      try {
        exportCreditReviewToPDF(payload);
        setExportMessage(`Saved ${activeQuarter?.label} Credit Review PDF report.`);
        setTimeout(() => setExportMessage(null), 4000);
      } catch (err) {
        console.error('Credit Review PDF export error:', err);
        setExportMessage('Unable to generate PDF report. Please try printing instead.');
      } finally {
        setIsExportingPdf(false);
      }
    }, 30);
  };

  const handlePrintReport = () => {
    const payload = buildExportPayload();
    if (!payload) return;
    setExportMessage(null);
    printCreditReviewReport(payload);
  };

  // PREMIUM ACCESS GATE
  if (!isPremium) {
    return (
      <div className="max-w-4xl mx-auto py-6">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-8 md:p-10 space-y-8">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <span>Premium Feature</span>
              <span aria-hidden="true">·</span>
              <span>Quarterly Credit Analytics</span>
            </div>
            <h2 className="text-3xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
              Quarterly Credit Reviews &amp; Multi-Period Benchmarking
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              Unlock comprehensive quarterly reviews built directly from the credit scores, card balances, limits, and debt history you save in What&apos;s My Credit Worth.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6 border-y border-gray-200 dark:border-gray-700">
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                01. Quarterly Credit Archive
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                Automatically compiles calendar-quarter credit reviews (Q1–Q4) tracking tri-bureau FICO averages, utilization tiers, and quarter-over-quarter standing.
              </p>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                02. Four Dedicated Comparison Horizons
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                Separate side-by-side comparisons against Previous Month, Previous 3 Months, Previous 6 Months, and Previous Year so short-term dips and long-term gains stay clear.
              </p>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                03. Pros &amp; Cons + Wins &amp; Losses
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                Clear breakdown of structural strengths, per-card utilization risks, top balance payoffs, credit limit changes, and bureau divergence.
              </p>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                04. Tailored Playbook &amp; Executive PDF Report
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                Exact dollar paydown targets, statement-date AZEO steps, DTI guidance, plus one-click Print and multi-page Professional PDF Report exports.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
              <FeatureShieldIcon className="w-5 h-5 text-brand-primary dark:text-blue-400 shrink-0" />
              <span>
                You currently have <strong className="font-mono tabular-nums text-gray-900 dark:text-gray-100">{savedMonthsAsc.length}</strong> saved {savedMonthsAsc.length === 1 ? 'month' : 'months'} ready to analyze upon upgrade.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenMembership}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-brand-primary hover:bg-brand-secondary text-white text-sm font-semibold rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <SparklesIcon className="w-4 h-4 text-amber-300" />
              <span>Upgrade to Premium</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // EMPTY STATE (Premium user with no saved months yet)
  if (!activeQuarter || savedMonthsAsc.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-10">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-8 text-center space-y-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
            No Saved Credit History Yet
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 max-w-lg mx-auto">
            Save your credit scores, credit cards, loans, and income for {formatMonthYear(currentMonthYear)} to generate your first Quarterly Credit Review and timeframe comparisons.
          </p>
          <button
            type="button"
            onClick={() => onEditMonth(currentMonthYear)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-primary hover:bg-brand-secondary text-white text-sm font-semibold rounded-lg transition-colors"
          >
            <EditIcon className="w-4 h-4" />
            <span>Add Data for {formatMonthYear(currentMonthYear)}</span>
          </button>
        </div>
      </div>
    );
  }

  const periodIndexMap: Record<ComparisonPeriodKey, string> = {
    '1m': '01',
    '3m': '02',
    '6m': '03',
    '1y': '04',
  };

  return (
    <div className="space-y-8 pb-8">
      {/* Top Review Workspace Header */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-gray-200 dark:border-gray-700">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
              <span>Premium Credit Review</span>
              <span aria-hidden="true">·</span>
              <span>{accountType === 'business' && businessName ? businessName : accountType === 'business' ? 'Business Account' : 'Personal Account'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{quarterlyReviews.length} {quarterlyReviews.length === 1 ? 'Quarter' : 'Quarters'} Archived</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{savedMonthsAsc.length} {savedMonthsAsc.length === 1 ? 'Month' : 'Months'} Saved</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
              Quarterly Credit Review — {activeQuarter.label}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-300 max-w-3xl">
              {activeQuarter.summaryText}
            </p>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {activeQuarter.monthsIncluded.length > 1 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="credit-review-anchor-month"
                    className="text-xs font-medium text-gray-600 dark:text-gray-400 whitespace-nowrap"
                  >
                    Review Month
                  </label>
                  <select
                    id="credit-review-anchor-month"
                    value={effectiveAnchorMonth}
                    onChange={(e) => setSelectedAnchorMonth(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-primary"
                  >
                    {[...activeQuarter.monthsIncluded].reverse().map((m) => (
                      <option key={m} value={m}>
                        {formatMonthYear(m, 'long')}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={handlePrintReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
                title="Print complete Quarterly Credit Review Report"
              >
                <PrinterIcon className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </button>

              <button
                type="button"
                onClick={handleSavePdf}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-primary hover:bg-brand-secondary disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                title="Download complete multi-page Quarterly Credit Review PDF Report"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>{isExportingPdf ? 'Generating PDF...' : 'Save PDF Report'}</span>
              </button>

              <button
                type="button"
                onClick={() => onEditMonth(effectiveAnchorMonth)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-700/80 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <EditIcon className="w-3.5 h-3.5" />
                <span>Edit {formatMonthYear(effectiveAnchorMonth, 'short')}</span>
              </button>
            </div>

            {exportMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {exportMessage}
              </p>
            )}
          </div>
        </div>

        {/* Selected Quarter 4-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="space-y-1">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block">
              Tri-Bureau Avg FICO 8
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
                {activeQuarter.snapshot.avgFico8 || '—'}
              </span>
              <span className="text-xs font-semibold text-brand-primary dark:text-blue-400">
                {activeQuarter.standing}
              </span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
              EX {activeQuarter.snapshot.experian} · EQ {activeQuarter.snapshot.equifax} · TU {activeQuarter.snapshot.transunion}
            </div>
          </div>

          <div className="space-y-1 sm:border-l sm:border-gray-200 dark:sm:border-gray-700 sm:pl-6">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block">
              Revolving Utilization
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
                {activeQuarter.snapshot.cardUtilization.toFixed(1)}%
              </span>
              {activeQuarter.qoqUtilizationDelta !== null && (
                <DeltaLabel
                  value={activeQuarter.qoqUtilizationDelta}
                  formatted={formatSignedPercent(activeQuarter.qoqUtilizationDelta)}
                  higherIsBetter={false}
                />
              )}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
              {formatCurrency(activeQuarter.snapshot.cardBalance)} of {formatCurrency(activeQuarter.snapshot.cardLimit)}
            </div>
          </div>

          <div className="space-y-1 lg:border-l lg:border-gray-200 dark:lg:border-gray-700 lg:pl-6">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block">
              Total Debt Footprint
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
                {formatCurrency(activeQuarter.snapshot.totalDebt)}
              </span>
            </div>
            <div className="text-xs">
              {activeQuarter.qoqDebtDelta !== null ? (
                <DeltaLabel
                  value={activeQuarter.qoqDebtDelta}
                  formatted={formatSignedCurrency(activeQuarter.qoqDebtDelta)}
                  higherIsBetter={false}
                />
              ) : (
                <span className="text-gray-500 dark:text-gray-400">Baseline quarter</span>
              )}
            </div>
          </div>

          <div className="space-y-1 sm:border-l sm:border-gray-200 dark:sm:border-gray-700 sm:pl-6">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block">
              Monthly DTI Ratio
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
                {activeQuarter.snapshot.dti.toFixed(1)}%
              </span>
              <span
                className={`text-xs font-semibold ${
                  activeQuarter.snapshot.dti <= 36
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : activeQuarter.snapshot.dti <= 43
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {activeQuarter.snapshot.dti <= 36
                  ? 'Prime Range'
                  : activeQuarter.snapshot.dti <= 43
                    ? 'Moderate'
                    : 'Elevated'}
              </span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
              {formatCurrency(activeQuarter.snapshot.monthlyBills)} bills / {formatCurrency(activeQuarter.snapshot.monthlyIncome)} mo
            </div>
          </div>
        </div>
      </div>

      {/* Quarterly Reviews Ledger + Multi-Quarter Score Trajectory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 flex flex-col">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Saved Quarterly Reviews
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Select any calendar quarter to update the timeframe comparisons below
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
              {quarterlyReviews.length} total
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
              <thead>
                <tr className="text-xs text-gray-500 dark:text-gray-400">
                  <th scope="col" className="py-2 pr-3 text-left font-semibold">Quarter</th>
                  <th scope="col" className="py-2 px-3 text-right font-semibold">Avg FICO</th>
                  <th scope="col" className="py-2 px-3 text-right font-semibold">QoQ Shift</th>
                  <th scope="col" className="py-2 px-3 text-right font-semibold">Util %</th>
                  <th scope="col" className="py-2 pl-3 text-right font-semibold">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                {quarterlyReviews.map((q) => {
                  const isSelected = q.quarterKey === activeQuarter.quarterKey;
                  return (
                    <tr
                      key={q.quarterKey}
                      onClick={() => setSelectedQuarterKey(q.quarterKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                          <span>{q.label}</span>
                          {isSelected && (
                            <span className="text-xs font-medium text-brand-primary dark:text-blue-400">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {q.rangeLabel} · {q.monthsIncluded.length}/3 mo saved
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                        {q.snapshot.avgFico8 || '—'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {q.qoqScoreDelta !== null ? (
                          <DeltaLabel
                            value={q.qoqScoreDelta}
                            formatted={formatSignedNumber(q.qoqScoreDelta, ' pts')}
                            higherIsBetter={true}
                          />
                        ) : (
                          <span className="text-xs text-gray-400 font-mono">Baseline</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300">
                        {q.snapshot.cardUtilization.toFixed(1)}%
                      </td>
                      <td className="py-3 pl-3 text-right text-xs font-semibold text-gray-700 dark:text-gray-300">
                        {q.standing}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
              Credit Score Trajectory
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Tri-bureau FICO 8 average across saved reporting months
            </p>
          </div>
          <div className="flex-1 min-h-[210px]">
            {trendChartData.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendChartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={['dataMin - 15', 'dataMax + 15']}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avgFico8"
                    name="Tri-Bureau Avg FICO"
                    stroke="#0D47A1"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#0D47A1' }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-center text-xs text-gray-500 dark:text-gray-400 px-4">
                Save at least two monthly snapshots to plot your multi-quarter credit trajectory.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Timeframe Comparison Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            Timeframe Credit Comparisons
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Anchored on {formatMonthYear(effectiveAnchorMonth, 'long')} ({activeQuarter.label}) — comparing Previous Month, 3 Months, 6 Months, and 1 Year
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Comparison timeframe filter"
          className="inline-flex items-center gap-1 p-1 bg-gray-200/70 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'all', label: 'All 4 Periods' },
              { id: '1m', label: 'Previous Month' },
              { id: '3m', label: 'Previous 3 Months' },
              { id: '6m', label: 'Previous 6 Months' },
              { id: '1y', label: 'Previous Year' },
            ] as Array<{ id: FilterView; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === tab.id}
              onClick={() => setActiveFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeFilter === tab.id
                  ? 'bg-white dark:bg-gray-700 text-brand-primary dark:text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Separated Comparison Sections */}
      <div className="space-y-8">
        {visibleComparisons.map((comparison) => (
          <PeriodComparisonSection
            key={comparison.key}
            indexNumber={periodIndexMap[comparison.key]}
            comparison={comparison}
            onEditMonth={onEditMonth}
          />
        ))}
      </div>
    </div>
  );
};

export default CreditReview;
