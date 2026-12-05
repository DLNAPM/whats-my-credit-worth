import jsPDF from 'jspdf';
import type { AccountType } from '../types';
import { formatCurrency, formatMonthYear } from './helpers';
import type {
  PeriodComparisonReview,
  QuarterlyReviewSummary,
  ReviewBullet,
  CreditRecommendation,
} from './creditReviewEngine';

export interface CreditReviewTrendPoint {
  month: string;
  avgFico8: number;
  utilization: number;
}

export interface CreditReviewExportParams {
  activeQuarter: QuarterlyReviewSummary;
  quarterlyReviews: QuarterlyReviewSummary[];
  comparisons: PeriodComparisonReview[];
  trendPoints: CreditReviewTrendPoint[];
  anchorMonthYear: string;
  savedMonthsCount: number;
  accountType?: AccountType;
  businessName?: string;
  userEmail?: string;
  displayName?: string;
}

const escapeHtml = (str: string): string => {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

/**
 * Standard built-in PDF fonts (Helvetica) use WinAnsiEncoding and cannot render
 * certain Unicode punctuation cleanly. Normalize strings before writing to jsPDF.
 */
const pdfSafe = (str: string): string => {
  if (!str) return '';
  return str
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, ' - ')
    .replace(/\u2013/g, '-')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2022/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
};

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

const getDeltaTone = (value: number, higherIsBetter: boolean): 'positive' | 'negative' | 'neutral' => {
  if (Math.abs(value) < 0.05) return 'neutral';
  return (higherIsBetter ? value > 0 : value < 0) ? 'positive' : 'negative';
};

const COMPANY_LOGO_SVG = `
<svg width="42" height="42" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;flex-shrink:0;">
  <rect width="48" height="48" rx="10" fill="#0D47A1" />
  <path d="M24 7L37 12.5V23.5C37 31.8 31.2 38.3 24 41C16.8 38.3 11 31.8 11 23.5V12.5L24 7Z" fill="#ffffff" fill-opacity="0.14" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M17 24.5L22 29.5L31 18.5" stroke="#F59E0B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

/**
 * Generates a crisp, multi-page vector PDF Quarterly Credit Review Report
 * directly via jsPDF (selectable text, native charts, clean page breaks,
 * running headers/footers, and all 4 separated comparison horizons).
 */
export function exportCreditReviewToPDF(params: CreditReviewExportParams): string {
  const {
    activeQuarter,
    quarterlyReviews,
    comparisons,
    trendPoints,
    anchorMonthYear,
    savedMonthsCount,
    accountType = 'personal',
    businessName = '',
    userEmail = '',
    displayName = '',
  } = params;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 215.9mm
  const pageHeight = pdf.internal.pageSize.getHeight(); // 279.4mm
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 187.9mm
  const topStartPage2 = 20;
  const bottomLimit = pageHeight - 19;

  // Color palette
  const NAVY: [number, number, number] = [13, 71, 161];
  const NAVY_DARK: [number, number, number] = [15, 23, 42];
  const BODY: [number, number, number] = [51, 65, 85];
  const MUTED: [number, number, number] = [100, 116, 139];
  const BORDER: [number, number, number] = [203, 213, 225];
  const SOFT_BG: [number, number, number] = [248, 250, 252];
  const SOFT_BLUE: [number, number, number] = [239, 246, 255];
  const GREEN: [number, number, number] = [4, 120, 87];
  const RED: [number, number, number] = [190, 18, 60];
  const AMBER: [number, number, number] = [180, 83, 9];

  const isBusiness = accountType === 'business';
  const recipientName =
    displayName ||
    (isBusiness && businessName ? businessName : '') ||
    userEmail ||
    'Premium Member';
  const accountLabel = isBusiness
    ? businessName
      ? `Business Account - ${businessName}`
      : 'Business Account'
    : 'Personal Credit Profile';
  const reportRef = `WMCW-CR-${activeQuarter.quarterKey}-${anchorMonthYear.replace('-', '')}`;
  const issuedDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = topStartPage2;
    }
  };

  const setDeltaColor = (tone: 'positive' | 'negative' | 'neutral') => {
    if (tone === 'positive') pdf.setTextColor(...GREEN);
    else if (tone === 'negative') pdf.setTextColor(...RED);
    else pdf.setTextColor(...MUTED);
  };

  // =========================================================================
  // PAGE 1: OFFICIAL LETTERHEAD
  // =========================================================================
  // Geometric Brand Emblem
  pdf.setFillColor(...NAVY);
  pdf.roundedRect(marginX, y, 11.5, 11.5, 2.2, 2.2, 'F');
  pdf.setDrawColor(255, 255, 255);
  pdf.setLineWidth(0.45);
  pdf.line(marginX + 5.75, y + 2, marginX + 9.2, y + 3.4);
  pdf.line(marginX + 9.2, y + 3.4, marginX + 9.2, y + 6.5);
  pdf.line(marginX + 9.2, y + 6.5, marginX + 5.75, y + 9.5);
  pdf.line(marginX + 5.75, y + 9.5, marginX + 2.3, y + 6.5);
  pdf.line(marginX + 2.3, y + 6.5, marginX + 2.3, y + 3.4);
  pdf.line(marginX + 2.3, y + 3.4, marginX + 5.75, y + 2);
  pdf.setDrawColor(245, 158, 11);
  pdf.setLineWidth(0.75);
  pdf.line(marginX + 3.8, y + 5.9, marginX + 5.2, y + 7.2);
  pdf.line(marginX + 5.2, y + 7.2, marginX + 7.8, y + 4.3);

  // Brand Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.setTextColor(...NAVY);
  pdf.text("WHAT'S MY CREDIT WORTH", marginX + 14.5, y + 5.2);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.2);
  pdf.setTextColor(...MUTED);
  pdf.text('QUARTERLY CREDIT REVIEW & MULTI-PERIOD BENCHMARK REPORT', marginX + 14.5, y + 9.8);

  // Right-aligned Report Metadata
  pdf.setFillColor(...NAVY);
  pdf.roundedRect(pageWidth - marginX - 42, y, 42, 5.2, 1, 1, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.2);
  pdf.setTextColor(255, 255, 255);
  pdf.text('PREMIUM CREDIT REVIEW', pageWidth - marginX - 21, y + 3.6, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(...BODY);
  pdf.text(pdfSafe(`Ref: ${reportRef}`), pageWidth - marginX, y + 8.8, { align: 'right' });
  pdf.text(pdfSafe(`Issued: ${issuedDate}`), pageWidth - marginX, y + 12.4, { align: 'right' });

  y += 15;
  pdf.setDrawColor(...NAVY);
  pdf.setLineWidth(0.7);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // =========================================================================
  // CLIENT PROFILE & REVIEW SCOPE BAR
  // =========================================================================
  pdf.setFillColor(...SOFT_BG);
  pdf.setDrawColor(...BORDER);
  pdf.setLineWidth(0.25);
  pdf.roundedRect(marginX, y, contentWidth, 16, 1.5, 1.5, 'FD');

  const colW3 = contentWidth / 3;
  // Column 1: Prepared For
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(...MUTED);
  pdf.text('PREPARED FOR', marginX + 4, y + 4.8);
  pdf.setFontSize(9.5);
  pdf.setTextColor(...NAVY_DARK);
  pdf.text(pdfSafe(recipientName).slice(0, 36), marginX + 4, y + 9.4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(...BODY);
  pdf.text(pdfSafe(accountLabel).slice(0, 40), marginX + 4, y + 13.4);

  // Column 2: Review Quarter
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(...MUTED);
  pdf.text('REVIEW QUARTER & ANCHOR', marginX + colW3 + 4, y + 4.8);
  pdf.setFontSize(9.5);
  pdf.setTextColor(...NAVY);
  pdf.text(pdfSafe(`${activeQuarter.label} (${activeQuarter.rangeLabel})`), marginX + colW3 + 4, y + 9.4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(...BODY);
  pdf.text(
    pdfSafe(`Anchor: ${formatMonthYear(anchorMonthYear, 'long')}`),
    marginX + colW3 + 4,
    y + 13.4
  );

  // Column 3: Standing & Archive Depth
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(...MUTED);
  pdf.text('CREDIT STANDING & ARCHIVE', marginX + colW3 * 2 + 4, y + 4.8);
  pdf.setFontSize(9.5);
  pdf.setTextColor(...NAVY_DARK);
  pdf.text(
    pdfSafe(`${activeQuarter.standing} (Avg FICO ${activeQuarter.snapshot.avgFico8 || '-'})`),
    marginX + colW3 * 2 + 4,
    y + 9.4
  );
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(...BODY);
  pdf.text(
    pdfSafe(`${quarterlyReviews.length} Quarters | ${savedMonthsCount} Months Saved`),
    marginX + colW3 * 2 + 4,
    y + 13.4
  );

  y += 21;

  // =========================================================================
  // EXECUTIVE SUMMARY & 4-COLUMN KPI STRIP
  // =========================================================================
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(...NAVY_DARK);
  pdf.text(pdfSafe(`Executive Credit Summary - ${activeQuarter.label}`), marginX, y);
  y += 4.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.8);
  pdf.setTextColor(...BODY);
  const summaryLines = pdf.splitTextToSize(pdfSafe(activeQuarter.summaryText), contentWidth);
  pdf.text(summaryLines, marginX, y);
  y += summaryLines.length * 4.1 + 3.5;

  // 4-KPI Strip
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 20;

  const kpis = [
    {
      label: 'TRI-BUREAU AVG FICO 8',
      value: `${activeQuarter.snapshot.avgFico8 || '-'}`,
      sub: `EX ${activeQuarter.snapshot.experian} | EQ ${activeQuarter.snapshot.equifax} | TU ${activeQuarter.snapshot.transunion}`,
      badge: activeQuarter.standing,
      tone: 'neutral' as const,
    },
    {
      label: 'REVOLVING UTILIZATION',
      value: `${activeQuarter.snapshot.cardUtilization.toFixed(1)}%`,
      sub: `${formatCurrency(activeQuarter.snapshot.cardBalance)} / ${formatCurrency(activeQuarter.snapshot.cardLimit)}`,
      badge:
        activeQuarter.qoqUtilizationDelta !== null
          ? `${formatSignedPercent(activeQuarter.qoqUtilizationDelta)} QoQ`
          : 'Baseline Qtr',
      tone:
        activeQuarter.qoqUtilizationDelta !== null
          ? getDeltaTone(activeQuarter.qoqUtilizationDelta, false)
          : ('neutral' as const),
    },
    {
      label: 'TOTAL DEBT FOOTPRINT',
      value: formatCurrency(activeQuarter.snapshot.totalDebt),
      sub: `${activeQuarter.snapshot.cardCount} cards | ${activeQuarter.snapshot.loanCount} loans`,
      badge:
        activeQuarter.qoqDebtDelta !== null
          ? `${formatSignedCurrency(activeQuarter.qoqDebtDelta)} QoQ`
          : 'Baseline Qtr',
      tone:
        activeQuarter.qoqDebtDelta !== null
          ? getDeltaTone(activeQuarter.qoqDebtDelta, false)
          : ('neutral' as const),
    },
    {
      label: 'MONTHLY DTI RATIO',
      value: `${activeQuarter.snapshot.dti.toFixed(1)}%`,
      sub: `${formatCurrency(activeQuarter.snapshot.monthlyBills)} / ${formatCurrency(activeQuarter.snapshot.monthlyIncome)}`,
      badge:
        activeQuarter.snapshot.dti <= 36
          ? 'Prime Range'
          : activeQuarter.snapshot.dti <= 43
            ? 'Moderate'
            : 'Elevated',
      tone:
        activeQuarter.snapshot.dti <= 36
          ? ('positive' as const)
          : activeQuarter.snapshot.dti <= 43
            ? ('neutral' as const)
            : ('negative' as const),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(x, y, kpiW, kpiH, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.6);
    pdf.setTextColor(...MUTED);
    pdf.text(pdfSafe(kpi.label), x + 3, y + 4.8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(...NAVY_DARK);
    pdf.text(pdfSafe(kpi.value), x + 3, y + 11.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    setDeltaColor(kpi.tone);
    pdf.text(pdfSafe(kpi.badge), x + kpiW - 3, y + 11.2, { align: 'right' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(...MUTED);
    pdf.text(pdfSafe(kpi.sub).slice(0, 32), x + 3, y + 16.8);
  });

  y += kpiH + 6.5;

  // =========================================================================
  // NATIVE VECTOR TRI-BUREAU FICO TRAJECTORY CHART
  // =========================================================================
  if (trendPoints.length >= 2) {
    ensureSpace(50);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(...NAVY_DARK);
    pdf.text('Tri-Bureau Average FICO 8 Trajectory', marginX, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(...MUTED);
    pdf.text(
      `Last ${trendPoints.length} saved reporting months`,
      pageWidth - marginX,
      y,
      { align: 'right' }
    );
    y += 3;

    const chartBoxH = 38;
    pdf.setFillColor(...SOFT_BG);
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(marginX, y, contentWidth, chartBoxH, 1.5, 1.5, 'FD');

    const plotLeft = marginX + 14;
    const plotRight = pageWidth - marginX - 6;
    const plotTop = y + 6;
    const plotBottom = y + chartBoxH - 8;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;

    const scores = trendPoints.map((p) => p.avgFico8);
    const rawMin = Math.min(...scores);
    const rawMax = Math.max(...scores);
    const minScore = Math.max(300, Math.floor((rawMin - 15) / 10) * 10);
    const maxScore = Math.min(850, Math.ceil((rawMax + 15) / 10) * 10);
    const scoreRange = Math.max(20, maxScore - minScore);

    // Horizontal gridlines (3 levels)
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(...MUTED);
    [0, 0.5, 1].forEach((ratio) => {
      const gy = plotBottom - ratio * plotH;
      const val = Math.round(minScore + ratio * scoreRange);
      pdf.line(plotLeft, gy, plotRight, gy);
      pdf.text(String(val), plotLeft - 2.5, gy + 1, { align: 'right' });
    });

    // Plot coordinates
    const coords = trendPoints.map((pt, i) => {
      const px =
        trendPoints.length === 1
          ? plotLeft + plotW / 2
          : plotLeft + (i / (trendPoints.length - 1)) * plotW;
      const py = plotBottom - ((pt.avgFico8 - minScore) / scoreRange) * plotH;
      return { x: px, y: py, pt };
    });

    // Connecting lines
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(0.75);
    for (let i = 0; i < coords.length - 1; i++) {
      pdf.line(coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y);
    }

    // Points & labels
    coords.forEach(({ x: px, y: py, pt }) => {
      pdf.setFillColor(...NAVY);
      pdf.circle(px, py, 1.1, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(...NAVY_DARK);
      pdf.text(String(pt.avgFico8), px, py - 2.2, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(...MUTED);
      pdf.text(pdfSafe(pt.month), px, plotBottom + 4.8, { align: 'center' });
    });

    y += chartBoxH + 6.5;
  }

  // =========================================================================
  // SAVED QUARTERLY REVIEWS ARCHIVE TABLE
  // =========================================================================
  ensureSpace(28);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(...NAVY_DARK);
  pdf.text('Saved Quarterly Reviews Archive', marginX, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(...MUTED);
  pdf.text(`${quarterlyReviews.length} calendar quarters recorded`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += 3;

  const qCols = [
    { label: 'Quarter', x: marginX + 2.5, align: 'left' as const },
    { label: 'Coverage', x: marginX + 42, align: 'left' as const },
    { label: 'Avg FICO 8', x: marginX + 94, align: 'right' as const },
    { label: 'QoQ Shift', x: marginX + 118, align: 'right' as const },
    { label: 'Util %', x: marginX + 139, align: 'right' as const },
    { label: 'Total Debt', x: marginX + 166, align: 'right' as const },
    { label: 'Standing', x: pageWidth - marginX - 2.5, align: 'right' as const },
  ];

  // Header row
  pdf.setFillColor(...NAVY);
  pdf.rect(marginX, y, contentWidth, 6.5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(255, 255, 255);
  qCols.forEach((c) => pdf.text(c.label, c.x, y + 4.4, { align: c.align }));
  y += 6.5;

  quarterlyReviews.forEach((q, idx) => {
    ensureSpace(7);
    const isActive = q.quarterKey === activeQuarter.quarterKey;
    if (isActive) {
      pdf.setFillColor(...SOFT_BLUE);
      pdf.rect(marginX, y, contentWidth, 6.6, 'F');
    } else if (idx % 2 === 1) {
      pdf.setFillColor(...SOFT_BG);
      pdf.rect(marginX, y, contentWidth, 6.6, 'F');
    }

    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.15);
    pdf.line(marginX, y + 6.6, pageWidth - marginX, y + 6.6);

    pdf.setFont('helvetica', isActive ? 'bold' : 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(...NAVY_DARK);
    pdf.text(pdfSafe(`${q.label}${isActive ? ' (Active)' : ''}`), qCols[0].x, y + 4.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...MUTED);
    pdf.text(pdfSafe(`${q.rangeLabel} (${q.monthsIncluded.length}/3 mo)`), qCols[1].x, y + 4.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...NAVY_DARK);
    pdf.text(String(q.snapshot.avgFico8 || '-'), qCols[2].x, y + 4.5, { align: 'right' });

    if (q.qoqScoreDelta !== null) {
      setDeltaColor(getDeltaTone(q.qoqScoreDelta, true));
      pdf.text(formatSignedNumber(q.qoqScoreDelta, ' pts'), qCols[3].x, y + 4.5, { align: 'right' });
    } else {
      pdf.setTextColor(...MUTED);
      pdf.text('Baseline', qCols[3].x, y + 4.5, { align: 'right' });
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...BODY);
    pdf.text(`${q.snapshot.cardUtilization.toFixed(1)}%`, qCols[4].x, y + 4.5, { align: 'right' });
    pdf.text(formatCurrency(q.snapshot.totalDebt), qCols[5].x, y + 4.5, { align: 'right' });

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...NAVY);
    pdf.text(pdfSafe(q.standing), qCols[6].x, y + 4.5, { align: 'right' });

    y += 6.6;
  });

  y += 6;

  // =========================================================================
  // HELPER: TWO-COLUMN BULLET LISTS (WINS/LOSSES & PROS/CONS)
  // =========================================================================
  const drawTwoColumnBullets = (
    leftTitle: string,
    leftItems: ReviewBullet[],
    leftEmpty: string,
    rightTitle: string,
    rightItems: ReviewBullet[],
    rightEmpty: string
  ) => {
    const colGap = 6;
    const colWidth = (contentWidth - colGap) / 2;
    const leftX = marginX;
    const rightX = marginX + colWidth + colGap;

    ensureSpace(22);

    // Draw column headers
    const drawColumnHeaders = () => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.6);
      pdf.setTextColor(...GREEN);
      pdf.text(pdfSafe(`${leftTitle} (${leftItems.length})`), leftX, y);

      pdf.setTextColor(...RED);
      pdf.text(pdfSafe(`${rightTitle} (${rightItems.length})`), rightX, y);

      y += 2;
      pdf.setDrawColor(...GREEN);
      pdf.setLineWidth(0.35);
      pdf.line(leftX, y, leftX + colWidth, y);
      pdf.setDrawColor(...RED);
      pdf.line(rightX, y, rightX + colWidth, y);
      y += 4;
    };

    drawColumnHeaders();

    const maxRows = Math.max(leftItems.length || 1, rightItems.length || 1);

    const measureItem = (item: ReviewBullet | undefined, emptyText: string, isFirst: boolean) => {
      if (!item) {
        if (!isFirst) return { titleLines: [], detailLines: [], metricText: '', height: 0 };
        const emptyLines = pdf.splitTextToSize(pdfSafe(emptyText), colWidth - 2);
        return { titleLines: [], detailLines: emptyLines, metricText: '', height: emptyLines.length * 3.6 + 2 };
      }
      const metricText = item.metric ? pdfSafe(item.metric) : '';
      const titleMaxW = metricText ? colWidth - 22 : colWidth - 2;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.1);
      const titleLines = pdf.splitTextToSize(pdfSafe(item.title), Math.max(30, titleMaxW));

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      const detailLines = pdf.splitTextToSize(pdfSafe(item.detail), colWidth - 2);

      const height = titleLines.length * 3.7 + detailLines.length * 3.5 + 3.2;
      return { titleLines, detailLines, metricText, height };
    };

    for (let i = 0; i < maxRows; i++) {
      const leftItem = leftItems[i];
      const rightItem = rightItems[i];
      const leftMeasured = measureItem(leftItem, leftEmpty, i === 0 && leftItems.length === 0);
      const rightMeasured = measureItem(rightItem, rightEmpty, i === 0 && rightItems.length === 0);
      const rowHeight = Math.max(leftMeasured.height, rightMeasured.height);

      if (rowHeight === 0) continue;

      if (y + rowHeight > bottomLimit) {
        pdf.addPage();
        y = topStartPage2;
        drawColumnHeaders();
      }

      // Render left cell
      if (leftItem) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.1);
        pdf.setTextColor(...NAVY_DARK);
        pdf.text(leftMeasured.titleLines, leftX, y);
        if (leftMeasured.metricText) {
          pdf.setFontSize(7.5);
          pdf.setTextColor(...GREEN);
          pdf.text(leftMeasured.metricText, leftX + colWidth, y, { align: 'right' });
        }
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.6);
        pdf.setTextColor(...BODY);
        pdf.text(leftMeasured.detailLines, leftX, y + leftMeasured.titleLines.length * 3.7 + 0.5);
      } else if (i === 0 && leftItems.length === 0) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.6);
        pdf.setTextColor(...MUTED);
        pdf.text(leftMeasured.detailLines, leftX, y);
      }

      // Render right cell
      if (rightItem) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.1);
        pdf.setTextColor(...NAVY_DARK);
        pdf.text(rightMeasured.titleLines, rightX, y);
        if (rightMeasured.metricText) {
          pdf.setFontSize(7.5);
          pdf.setTextColor(...RED);
          pdf.text(rightMeasured.metricText, rightX + colWidth, y, { align: 'right' });
        }
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.6);
        pdf.setTextColor(...BODY);
        pdf.text(rightMeasured.detailLines, rightX, y + rightMeasured.titleLines.length * 3.7 + 0.5);
      } else if (i === 0 && rightItems.length === 0) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.6);
        pdf.setTextColor(...MUTED);
        pdf.text(rightMeasured.detailLines, rightX, y);
      }

      y += rowHeight;
    }

    y += 3;
  };

  // =========================================================================
  // HELPER: RECOMMENDATIONS LIST
  // =========================================================================
  const drawRecommendations = (recommendations: CreditRecommendation[]) => {
    if (recommendations.length === 0) return;

    ensureSpace(18);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    pdf.setTextColor(...NAVY);
    pdf.text('Recommendations for Future Credit Performance', marginX, y);
    y += 2;
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(0.35);
    pdf.line(marginX, y, pageWidth - marginX, y);
    y += 4;

    recommendations.forEach((rec, idx) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.7);
      const actionLines = pdf.splitTextToSize(pdfSafe(rec.action), contentWidth - 10);
      const impactLines = pdf.splitTextToSize(
        pdfSafe(`Expected impact: ${rec.expectedImpact}`),
        contentWidth - 10
      );
      const itemH = 4.6 + actionLines.length * 3.5 + impactLines.length * 3.4 + 3.2;

      ensureSpace(itemH);

      // Priority color
      const pColor =
        rec.priority === 'High' ? RED : rec.priority === 'Medium' ? AMBER : NAVY;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor(...NAVY_DARK);
      pdf.text(pdfSafe(`0${idx + 1}. ${rec.title}`), marginX + 1, y);

      pdf.setFontSize(7.3);
      pdf.setTextColor(...pColor);
      pdf.text(`${rec.priority.toUpperCase()} PRIORITY`, pageWidth - marginX - 1, y, {
        align: 'right',
      });

      y += 4;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.7);
      pdf.setTextColor(...BODY);
      pdf.text(actionLines, marginX + 6, y);
      y += actionLines.length * 3.5 + 0.6;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.3);
      pdf.setTextColor(...MUTED);
      pdf.text(impactLines, marginX + 6, y);
      y += impactLines.length * 3.4 + 2.8;
    });
  };

  // =========================================================================
  // SEPARATED COMPARISON SECTIONS (01–04)
  // =========================================================================
  const periodNumbers = ['01', '02', '03', '04'];

  comparisons.forEach((comp, index) => {
    // Always start each major comparison horizon on a fresh page for clean executive presentation
    pdf.addPage();
    y = topStartPage2;

    const sectionNo = periodNumbers[index] || `0${index + 1}`;
    const windowText =
      comp.matchType === 'exact' && comp.matchedMonthYear
        ? `${formatMonthYear(comp.matchedMonthYear, 'short')} to ${formatMonthYear(comp.anchor.monthYear, 'short')}`
        : comp.matchType === 'nearest' && comp.matchedMonthYear
          ? `Nearest saved: ${formatMonthYear(comp.matchedMonthYear, 'short')} to ${formatMonthYear(comp.anchor.monthYear, 'short')}`
          : `Target baseline: ${formatMonthYear(comp.targetMonthYear, 'long')}`;

    // Section Banner
    pdf.setFillColor(...SOFT_BLUE);
    pdf.setDrawColor(191, 219, 254);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(marginX, y, contentWidth, 14.5, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.setTextColor(...NAVY);
    pdf.text(pdfSafe(`${comp.subtitle.toUpperCase()}  |  ${windowText}`), marginX + 4, y + 4.8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(...NAVY_DARK);
    pdf.text(pdfSafe(`${sectionNo}. ${comp.label}`), marginX + 4, y + 11.2);

    if (comp.deltas && comp.baseline) {
      const rightEdge = pageWidth - marginX - 4;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      setDeltaColor(getDeltaTone(comp.deltas.avgFico8, true));
      pdf.text(
        `FICO: ${formatSignedNumber(comp.deltas.avgFico8, ' pts')}`,
        rightEdge,
        y + 5.2,
        { align: 'right' }
      );

      setDeltaColor(getDeltaTone(comp.deltas.cardUtilization, false));
      pdf.text(
        `Util: ${formatSignedPercent(comp.deltas.cardUtilization)}   |   Cards: ${formatSignedCurrency(comp.deltas.cardBalance)}`,
        rightEdge,
        y + 10.8,
        { align: 'right' }
      );
    } else {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(...AMBER);
      pdf.text('BASELINE NOT YET SAVED', pageWidth - marginX - 4, y + 8.5, { align: 'right' });
    }

    y += 19;

    // Metrics Comparison Table OR Missing Baseline Box
    if (comp.baseline && comp.deltas) {
      const mCols = [
        { label: 'Credit Metric', x: marginX + 2.5, align: 'left' as const },
        {
          label: formatMonthYear(comp.baseline.monthYear, 'short'),
          x: marginX + 112,
          align: 'right' as const,
        },
        {
          label: formatMonthYear(comp.anchor.monthYear, 'short'),
          x: marginX + 148,
          align: 'right' as const,
        },
        { label: 'Period Change', x: pageWidth - marginX - 2.5, align: 'right' as const },
      ];

      pdf.setFillColor(...NAVY_DARK);
      pdf.rect(marginX, y, contentWidth, 6.2, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(255, 255, 255);
      mCols.forEach((c) => pdf.text(pdfSafe(c.label), c.x, y + 4.3, { align: c.align }));
      y += 6.2;

      const metricRows: Array<{
        name: string;
        baseVal: string;
        currVal: string;
        deltaStr: string;
        tone: 'positive' | 'negative' | 'neutral';
      }> = [
        {
          name: `Tri-Bureau Avg FICO 8 (EX ${comp.anchor.experian} | EQ ${comp.anchor.equifax} | TU ${comp.anchor.transunion})`,
          baseVal: String(comp.baseline.avgFico8 || '-'),
          currVal: String(comp.anchor.avgFico8 || '-'),
          deltaStr: formatSignedNumber(comp.deltas.avgFico8, ' pts'),
          tone: getDeltaTone(comp.deltas.avgFico8, true),
        },
      ];

      if (comp.anchor.mortgageScore > 0 || comp.baseline.mortgageScore > 0) {
        metricRows.push({
          name: comp.anchor.mortgageLabel,
          baseVal: String(comp.baseline.mortgageScore || '-'),
          currVal: String(comp.anchor.mortgageScore || '-'),
          deltaStr: formatSignedNumber(comp.deltas.mortgageScore, ' pts'),
          tone: getDeltaTone(comp.deltas.mortgageScore, true),
        });
      }

      metricRows.push(
        {
          name: 'Revolving Credit Utilization',
          baseVal: `${comp.baseline.cardUtilization.toFixed(1)}%`,
          currVal: `${comp.anchor.cardUtilization.toFixed(1)}%`,
          deltaStr: formatSignedPercent(comp.deltas.cardUtilization),
          tone: getDeltaTone(comp.deltas.cardUtilization, false),
        },
        {
          name: 'Credit Card Balance / Limits',
          baseVal: `${formatCurrency(comp.baseline.cardBalance)} / ${formatCurrency(comp.baseline.cardLimit)}`,
          currVal: `${formatCurrency(comp.anchor.cardBalance)} / ${formatCurrency(comp.anchor.cardLimit)}`,
          deltaStr: formatSignedCurrency(comp.deltas.cardBalance),
          tone: getDeltaTone(comp.deltas.cardBalance, false),
        },
        {
          name: 'Total Debt (Cards + Loans)',
          baseVal: formatCurrency(comp.baseline.totalDebt),
          currVal: formatCurrency(comp.anchor.totalDebt),
          deltaStr: formatSignedCurrency(comp.deltas.totalDebt),
          tone: getDeltaTone(comp.deltas.totalDebt, false),
        },
        {
          name: 'Debt-to-Income (DTI) Ratio',
          baseVal: `${comp.baseline.dti.toFixed(1)}%`,
          currVal: `${comp.anchor.dti.toFixed(1)}%`,
          deltaStr: formatSignedPercent(comp.deltas.dti),
          tone: getDeltaTone(comp.deltas.dti, false),
        }
      );

      metricRows.forEach((row, rIdx) => {
        ensureSpace(6.5);
        if (rIdx % 2 === 1) {
          pdf.setFillColor(...SOFT_BG);
          pdf.rect(marginX, y, contentWidth, 6.4, 'F');
        }
        pdf.setDrawColor(226, 232, 240);
        pdf.setLineWidth(0.15);
        pdf.line(marginX, y + 6.4, pageWidth - marginX, y + 6.4);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.8);
        pdf.setTextColor(...NAVY_DARK);
        pdf.text(pdfSafe(row.name), mCols[0].x, y + 4.4);

        pdf.setTextColor(...MUTED);
        pdf.text(pdfSafe(row.baseVal), mCols[1].x, y + 4.4, { align: 'right' });

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...NAVY_DARK);
        pdf.text(pdfSafe(row.currVal), mCols[2].x, y + 4.4, { align: 'right' });

        setDeltaColor(row.tone);
        pdf.text(pdfSafe(row.deltaStr), mCols[3].x, y + 4.4, { align: 'right' });

        y += 6.4;
      });

      y += 6;

      // Wins & Losses
      drawTwoColumnBullets(
        'Wins',
        comp.wins,
        'No measurable credit gains recorded in this window.',
        'Losses',
        comp.losses,
        'No negative regressions recorded in this window.'
      );
    } else {
      pdf.setFillColor(...SOFT_BG);
      pdf.setDrawColor(...BORDER);
      pdf.setLineWidth(0.25);
      pdf.roundedRect(marginX, y, contentWidth, 14, 1.5, 1.5, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor(...NAVY_DARK);
      pdf.text(
        pdfSafe(`No saved baseline found for ${comp.label.toLowerCase()} (${formatMonthYear(comp.targetMonthYear, 'long')}).`),
        marginX + 4,
        y + 5.5
      );
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(...BODY);
      pdf.text(
        pdfSafe(
          `Save credit scores and balances for ${formatMonthYear(comp.targetMonthYear, 'long')} to unlock full period-over-period Wins & Losses. Current Pros, Cons, and Recommendations follow below.`
        ),
        marginX + 4,
        y + 10.2,
        { maxWidth: contentWidth - 8 }
      );
      y += 18;
    }

    // Pros & Cons
    drawTwoColumnBullets(
      'Pros',
      comp.pros,
      'Add credit scores and revolving limits to identify profile strengths.',
      'Cons',
      comp.cons,
      'No structural credit weaknesses detected.'
    );

    // Recommendations
    drawRecommendations(comp.recommendations);
  });

  // =========================================================================
  // COMPLIANCE DISCLAIMER & SIGN-OFF BLOCK
  // =========================================================================
  ensureSpace(26);
  y += 4;
  pdf.setDrawColor(...BORDER);
  pdf.setLineWidth(0.4);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 4.5;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...NAVY_DARK);
  pdf.text('DISCLAIMER & ADVISORY NOTICE', marginX, y);
  y += 3.6;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.1);
  pdf.setTextColor(...MUTED);
  const disclaimerText =
    "This Quarterly Credit Review Report is compiled deterministically from the monthly credit scores, revolving accounts, loan balances, and income data saved in What's My Credit Worth. All comparisons, pros, cons, wins, losses, and future recommendations are provided strictly for personal educational and strategic credit planning purposes and do not constitute formal credit repair, legal, tax, or underwriting advice. Actual lending terms and credit scores depend on official bureau reports and lender underwriting criteria.";
  const disclaimerLines = pdf.splitTextToSize(pdfSafe(disclaimerText), contentWidth);
  pdf.text(disclaimerLines, marginX, y);

  // =========================================================================
  // RUNNING HEADERS (PAGES 2+) & FOOTERS (ALL PAGES)
  // =========================================================================
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);

    if (p > 1) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.4);
      pdf.setTextColor(...NAVY);
      pdf.text(
        pdfSafe(`WHAT'S MY CREDIT WORTH  |  QUARTERLY CREDIT REVIEW (${activeQuarter.label})`),
        marginX,
        11.5
      );
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...MUTED);
      pdf.text(pdfSafe(`Ref: ${reportRef}`), pageWidth - marginX, 11.5, { align: 'right' });
      pdf.setDrawColor(...BORDER);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, 13.5, pageWidth - marginX, 13.5);
    }

    // Footer
    const footerY = pageHeight - 10;
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, footerY - 3.5, pageWidth - marginX, footerY - 3.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(...MUTED);
    pdf.text(
      pdfSafe(`Confidential  |  Prepared for ${recipientName}  |  What's My Credit Worth`),
      marginX,
      footerY
    );
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footerY, { align: 'right' });
  }

  const cleanDate = new Date().toISOString().slice(0, 10);
  const sanitizedProfile = isBusiness
    ? businessName
      ? businessName.replace(/[^a-zA-Z0-9]/g, '_')
      : 'Business'
    : 'Personal';
  const filename = `WMCW_Credit_Review_${activeQuarter.quarterKey}_${sanitizedProfile}_${cleanDate}.pdf`;

  pdf.save(filename);
  return filename;
}

/**
 * Generates an inline SVG FICO trajectory chart for the Print HTML report.
 */
function buildPrintSvgChart(points: CreditReviewTrendPoint[]): string {
  if (points.length < 2) return '';
  const w = 720;
  const h = 150;
  const padL = 42;
  const padR = 24;
  const padT = 22;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const scores = points.map((p) => p.avgFico8);
  const minScore = Math.max(300, Math.floor((Math.min(...scores) - 15) / 10) * 10);
  const maxScore = Math.min(850, Math.ceil((Math.max(...scores) + 15) / 10) * 10);
  const range = Math.max(20, maxScore - minScore);

  const coords = points.map((pt, i) => ({
    x: padL + (i / (points.length - 1)) * plotW,
    y: padT + plotH - ((pt.avgFico8 - minScore) / range) * plotH,
    pt,
  }));

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const gridLevels = [0, 0.5, 1]
    .map((r) => {
      const gy = padT + plotH - r * plotH;
      const val = Math.round(minScore + r * range);
      return `
        <line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 3" />
        <text x="${padL - 8}" y="${(gy + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${val}</text>
      `;
    })
    .join('');

  const dotsAndLabels = coords
    .map(
      ({ x, y, pt }) => `
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#0D47A1" />
      <text x="${x.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${pt.avgFico8}</text>
      <text x="${x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#64748b">${escapeHtml(pt.month)}</text>
    `
    )
    .join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" xmlns="http://www.w3.org/2000/svg" style="display:block;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      ${gridLevels}
      <polyline fill="none" stroke="#0D47A1" stroke-width="2.5" points="${polyline}" />
      ${dotsAndLabels}
    </svg>
  `;
}

/**
 * Prints the Quarterly Credit Review as a clean, light-mode institutional report
 * using a hidden same-origin iframe (works reliably inside embedded iframes without popups).
 */
export function printCreditReviewReport(params: CreditReviewExportParams): void {
  const {
    activeQuarter,
    quarterlyReviews,
    comparisons,
    trendPoints,
    anchorMonthYear,
    savedMonthsCount,
    accountType = 'personal',
    businessName = '',
    userEmail = '',
    displayName = '',
  } = params;

  const isBusiness = accountType === 'business';
  const recipientName =
    displayName ||
    (isBusiness && businessName ? businessName : '') ||
    userEmail ||
    'Premium Member';
  const accountLabel = isBusiness
    ? businessName
      ? `Business Account — ${businessName}`
      : 'Business Account'
    : 'Personal Credit Profile';
  const reportRef = `WMCW-CR-${activeQuarter.quarterKey}-${anchorMonthYear.replace('-', '')}`;
  const issuedDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const deltaSpan = (value: number, formatted: string, higherIsBetter: boolean) => {
    const tone = getDeltaTone(value, higherIsBetter);
    const color = tone === 'positive' ? '#047857' : tone === 'negative' ? '#be123c' : '#64748b';
    return `<span class="mono" style="color:${color};font-weight:700;">${escapeHtml(formatted)}</span>`;
  };

  const renderBulletList = (
    heading: string,
    tone: 'positive' | 'negative',
    items: ReviewBullet[],
    emptyMsg: string
  ) => {
    const color = tone === 'positive' ? '#047857' : '#be123c';
    return `
      <div class="bullet-col">
        <div class="bullet-col-header" style="border-bottom:1.5px solid ${color};color:${color};">
          <span>${escapeHtml(heading)}</span>
          <span class="mono" style="font-size:10px;color:#64748b;">${items.length} ${items.length === 1 ? 'item' : 'items'}</span>
        </div>
        ${
          items.length === 0
            ? `<p class="empty-msg">${escapeHtml(emptyMsg)}</p>`
            : `<ul class="bullet-list">
                ${items
                  .map(
                    (it) => `
                  <li>
                    <div class="bullet-top">
                      <strong>${escapeHtml(it.title)}</strong>
                      ${it.metric ? `<span class="mono" style="color:${color};font-weight:700;font-size:10px;white-space:nowrap;">${escapeHtml(it.metric)}</span>` : ''}
                    </div>
                    <p>${escapeHtml(it.detail)}</p>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
        }
      </div>
    `;
  };

  const periodNumbers = ['01', '02', '03', '04'];

  const comparisonsHtml = comparisons
    .map((comp, idx) => {
      const sectionNo = periodNumbers[idx] || `0${idx + 1}`;
      const windowText =
        comp.matchType === 'exact' && comp.matchedMonthYear
          ? `${formatMonthYear(comp.matchedMonthYear, 'short')} to ${formatMonthYear(comp.anchor.monthYear, 'short')}`
          : comp.matchType === 'nearest' && comp.matchedMonthYear
            ? `Nearest saved: ${formatMonthYear(comp.matchedMonthYear, 'short')} to ${formatMonthYear(comp.anchor.monthYear, 'short')}`
            : `Target baseline: ${formatMonthYear(comp.targetMonthYear, 'long')}`;

      const metricsHtml =
        comp.baseline && comp.deltas
          ? `
          <table class="data-table">
            <thead>
              <tr>
                <th style="text-align:left;">Credit Metric</th>
                <th style="text-align:right;">${escapeHtml(formatMonthYear(comp.baseline.monthYear, 'short'))}</th>
                <th style="text-align:right;">${escapeHtml(formatMonthYear(comp.anchor.monthYear, 'short'))}</th>
                <th style="text-align:right;">Period Change</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>Tri-Bureau Avg FICO 8</strong>
                  <div class="sub-note mono">EX ${comp.anchor.experian} · EQ ${comp.anchor.equifax} · TU ${comp.anchor.transunion}</div>
                </td>
                <td class="num mono">${comp.baseline.avgFico8 || '—'}</td>
                <td class="num mono"><strong>${comp.anchor.avgFico8 || '—'}</strong></td>
                <td class="num">${deltaSpan(comp.deltas.avgFico8, formatSignedNumber(comp.deltas.avgFico8, ' pts'), true)}</td>
              </tr>
              ${
                comp.anchor.mortgageScore > 0 || comp.baseline.mortgageScore > 0
                  ? `
                <tr>
                  <td><strong>${escapeHtml(comp.anchor.mortgageLabel)}</strong></td>
                  <td class="num mono">${comp.baseline.mortgageScore || '—'}</td>
                  <td class="num mono"><strong>${comp.anchor.mortgageScore || '—'}</strong></td>
                  <td class="num">${deltaSpan(comp.deltas.mortgageScore, formatSignedNumber(comp.deltas.mortgageScore, ' pts'), true)}</td>
                </tr>`
                  : ''
              }
              <tr>
                <td><strong>Revolving Credit Utilization</strong></td>
                <td class="num mono">${comp.baseline.cardUtilization.toFixed(1)}%</td>
                <td class="num mono"><strong>${comp.anchor.cardUtilization.toFixed(1)}%</strong></td>
                <td class="num">${deltaSpan(comp.deltas.cardUtilization, formatSignedPercent(comp.deltas.cardUtilization), false)}</td>
              </tr>
              <tr>
                <td><strong>Credit Card Balance / Limits</strong></td>
                <td class="num mono">${formatCurrency(comp.baseline.cardBalance)} / ${formatCurrency(comp.baseline.cardLimit)}</td>
                <td class="num mono"><strong>${formatCurrency(comp.anchor.cardBalance)} / ${formatCurrency(comp.anchor.cardLimit)}</strong></td>
                <td class="num">${deltaSpan(comp.deltas.cardBalance, formatSignedCurrency(comp.deltas.cardBalance), false)}</td>
              </tr>
              <tr>
                <td><strong>Total Debt (Cards + Loans)</strong></td>
                <td class="num mono">${formatCurrency(comp.baseline.totalDebt)}</td>
                <td class="num mono"><strong>${formatCurrency(comp.anchor.totalDebt)}</strong></td>
                <td class="num">${deltaSpan(comp.deltas.totalDebt, formatSignedCurrency(comp.deltas.totalDebt), false)}</td>
              </tr>
              <tr>
                <td><strong>Debt-to-Income (DTI) Ratio</strong></td>
                <td class="num mono">${comp.baseline.dti.toFixed(1)}%</td>
                <td class="num mono"><strong>${comp.anchor.dti.toFixed(1)}%</strong></td>
                <td class="num">${deltaSpan(comp.deltas.dti, formatSignedPercent(comp.deltas.dti), false)}</td>
              </tr>
            </tbody>
          </table>
        `
          : `
          <div class="missing-box">
            <strong>No saved baseline found for ${escapeHtml(comp.label.toLowerCase())} (${escapeHtml(formatMonthYear(comp.targetMonthYear, 'long'))})</strong>
            <p>Save credit scores and balances for ${escapeHtml(formatMonthYear(comp.targetMonthYear, 'long'))} to unlock full period-over-period Wins &amp; Losses. Current profile Pros, Cons, and Recommendations are included below.</p>
          </div>
        `;

      const winsLossesHtml = comp.baseline
        ? `
          <div class="two-col">
            ${renderBulletList('Wins', 'positive', comp.wins, 'No measurable credit gains recorded in this window.')}
            ${renderBulletList('Losses', 'negative', comp.losses, 'No negative regressions recorded in this window.')}
          </div>
        `
        : '';

      const recsHtml = `
        <div class="recs-block">
          <div class="recs-title">Recommendations for Future Credit Performance</div>
          <ol class="recs-list">
            ${comp.recommendations
              .map((rec, rIdx) => {
                const pColor =
                  rec.priority === 'High'
                    ? '#be123c'
                    : rec.priority === 'Medium'
                      ? '#b45309'
                      : '#0D47A1';
                return `
                  <li>
                    <div class="rec-header">
                      <div>
                        <span class="mono" style="color:#64748b;margin-right:6px;">0${rIdx + 1}.</span>
                        <strong>${escapeHtml(rec.title)}</strong>
                      </div>
                      <span style="color:${pColor};font-weight:700;font-size:10px;text-transform:uppercase;">${escapeHtml(rec.priority)} Priority</span>
                    </div>
                    <p class="rec-action">${escapeHtml(rec.action)}</p>
                    <div class="rec-impact">Expected impact: <strong>${escapeHtml(rec.expectedImpact)}</strong></div>
                  </li>
                `;
              })
              .join('')}
          </ol>
        </div>
      `;

      return `
        <section class="comparison-page">
          <div class="section-banner">
            <div>
              <div class="banner-eyebrow">${escapeHtml(comp.subtitle)} · ${escapeHtml(windowText)}</div>
              <h2>${sectionNo}. ${escapeHtml(comp.label)}</h2>
            </div>
            ${
              comp.deltas && comp.baseline
                ? `<div class="banner-deltas">
                    <div>Avg FICO: ${deltaSpan(comp.deltas.avgFico8, formatSignedNumber(comp.deltas.avgFico8, ' pts'), true)}</div>
                    <div>Util: ${deltaSpan(comp.deltas.cardUtilization, formatSignedPercent(comp.deltas.cardUtilization), false)} · Cards: ${deltaSpan(comp.deltas.cardBalance, formatSignedCurrency(comp.deltas.cardBalance), false)}</div>
                  </div>`
                : `<div class="banner-deltas" style="color:#b45309;font-weight:700;">Baseline Not Yet Saved</div>`
            }
          </div>

          ${metricsHtml}
          ${winsLossesHtml}

          <div class="two-col">
            ${renderBulletList('Pros', 'positive', comp.pros, 'Add credit scores and revolving limits to identify profile strengths.')}
            ${renderBulletList('Cons', 'negative', comp.cons, 'No structural credit weaknesses detected.')}
          </div>

          ${recsHtml}
        </section>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <title>Quarterly Credit Review — ${escapeHtml(activeQuarter.label)}</title>
        <style>
          @page { size: letter; margin: 13mm 14mm; }
          * { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 0;
            font-size: 11px;
            line-height: 1.45;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
          .letterhead {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0D47A1;
            padding-bottom: 12px;
            margin-bottom: 14px;
          }
          .brand-wrap { display: flex; align-items: center; gap: 12px; }
          .brand-title { font-size: 18px; font-weight: 900; color: #0D47A1; letter-spacing: -0.3px; }
          .brand-sub { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }
          .meta-right { text-align: right; font-size: 10px; color: #475569; line-height: 1.5; }
          .badge-dark {
            display: inline-block;
            background: #0D47A1;
            color: #ffffff;
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            padding: 3px 9px;
            border-radius: 4px;
            margin-bottom: 4px;
          }
          .profile-strip {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 12px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 10px 14px;
            margin-bottom: 16px;
          }
          .strip-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
          .strip-val { font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 2px; }
          .strip-sub { font-size: 10px; color: #475569; margin-top: 1px; }
          h1.exec-title { font-size: 15px; font-weight: 800; color: #0f172a; margin: 0 0 4px 0; }
          .exec-summary { font-size: 11px; color: #334155; margin: 0 0 14px 0; }
          .kpi-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 10px;
            margin-bottom: 18px;
          }
          .kpi-card {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 10px 12px;
            background: #ffffff;
            break-inside: avoid;
          }
          .kpi-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          .kpi-val { font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 4px; }
          .kpi-sub { font-size: 9.5px; color: #64748b; margin-top: 3px; }
          .block-heading {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            margin: 14px 0 6px 0;
          }
          .block-heading h3 { font-size: 12px; font-weight: 800; color: #0f172a; margin: 0; }
          .block-heading span { font-size: 10px; color: #64748b; }
          table.data-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
            font-size: 10.5px;
          }
          table.data-table th {
            background: #0f172a;
            color: #ffffff;
            font-weight: 700;
            font-size: 9.5px;
            padding: 6px 8px;
          }
          table.data-table td {
            padding: 6px 8px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
          }
          table.data-table tbody tr:nth-child(even) { background: #f8fafc; }
          table.data-table td.num { text-align: right; white-space: nowrap; }
          .sub-note { font-size: 9.5px; color: #64748b; margin-top: 1px; }
          .comparison-page {
            page-break-before: always;
            break-before: page;
          }
          .section-banner {
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            border-radius: 8px;
            padding: 10px 14px;
            margin-bottom: 14px;
          }
          .banner-eyebrow { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #0D47A1; letter-spacing: 0.05em; }
          .section-banner h2 { font-size: 15px; font-weight: 800; color: #0f172a; margin: 2px 0 0 0; }
          .banner-deltas { text-align: right; font-size: 10px; color: #334155; line-height: 1.5; }
          .missing-box {
            background: #f8fafc;
            border: 1px dashed #cbd5e1;
            border-radius: 8px;
            padding: 10px 14px;
            margin-bottom: 14px;
          }
          .missing-box p { margin: 4px 0 0 0; font-size: 10px; color: #475569; }
          .two-col {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
            margin-bottom: 14px;
          }
          .bullet-col { break-inside: avoid; }
          .bullet-col-header {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            font-size: 11px;
            font-weight: 800;
            padding-bottom: 4px;
            margin-bottom: 6px;
          }
          .bullet-list { list-style: none; margin: 0; padding: 0; }
          .bullet-list li {
            padding: 5px 0;
            border-bottom: 1px solid #f1f5f9;
            break-inside: avoid;
          }
          .bullet-list li:last-child { border-bottom: none; }
          .bullet-top { display: flex; justify-content: space-between; gap: 8px; font-size: 10.5px; color: #0f172a; }
          .bullet-list p { margin: 2px 0 0 0; font-size: 10px; color: #475569; }
          .empty-msg { font-size: 10px; color: #64748b; font-style: italic; margin: 4px 0; }
          .recs-block {
            border-top: 1.5px solid #0D47A1;
            padding-top: 8px;
            margin-top: 8px;
          }
          .recs-title { font-size: 11.5px; font-weight: 800; color: #0D47A1; margin-bottom: 6px; }
          .recs-list { list-style: none; margin: 0; padding: 0; }
          .recs-list li {
            padding: 6px 0;
            border-bottom: 1px solid #f1f5f9;
            break-inside: avoid;
          }
          .recs-list li:last-child { border-bottom: none; }
          .rec-header { display: flex; justify-content: space-between; align-items: baseline; font-size: 10.5px; }
          .rec-action { margin: 3px 0 2px 20px; font-size: 10px; color: #334155; }
          .rec-impact { margin-left: 20px; font-size: 9.5px; color: #64748b; }
          .disclaimer {
            margin-top: 22px;
            padding-top: 10px;
            border-top: 1.5px solid #cbd5e1;
            font-size: 9px;
            color: #64748b;
            line-height: 1.45;
            break-inside: avoid;
          }
        </style>
      </head>
      <body>
        <div class="letterhead">
          <div class="brand-wrap">
            ${COMPANY_LOGO_SVG}
            <div>
              <div class="brand-title">WHAT'S MY CREDIT WORTH</div>
              <div class="brand-sub">Quarterly Credit Review &amp; Multi-Period Benchmark Report</div>
            </div>
          </div>
          <div class="meta-right">
            <div class="badge-dark">Premium Credit Review</div>
            <div><strong>Ref:</strong> <span class="mono">${escapeHtml(reportRef)}</span></div>
            <div><strong>Issued:</strong> ${escapeHtml(issuedDate)}</div>
          </div>
        </div>

        <div class="profile-strip">
          <div>
            <div class="strip-label">Prepared For</div>
            <div class="strip-val">${escapeHtml(recipientName)}</div>
            <div class="strip-sub">${escapeHtml(accountLabel)}</div>
          </div>
          <div>
            <div class="strip-label">Review Quarter &amp; Anchor</div>
            <div class="strip-val" style="color:#0D47A1;">${escapeHtml(activeQuarter.label)} (${escapeHtml(activeQuarter.rangeLabel)})</div>
            <div class="strip-sub">Anchor: ${escapeHtml(formatMonthYear(anchorMonthYear, 'long'))}</div>
          </div>
          <div>
            <div class="strip-label">Credit Standing &amp; Archive</div>
            <div class="strip-val">${escapeHtml(activeQuarter.standing)} (Avg FICO ${activeQuarter.snapshot.avgFico8 || '—'})</div>
            <div class="strip-sub">${quarterlyReviews.length} Quarters · ${savedMonthsCount} Months Saved</div>
          </div>
        </div>

        <h1 class="exec-title">Executive Credit Summary — ${escapeHtml(activeQuarter.label)}</h1>
        <p class="exec-summary">${escapeHtml(activeQuarter.summaryText)}</p>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Tri-Bureau Avg FICO 8</div>
            <div class="kpi-val mono">${activeQuarter.snapshot.avgFico8 || '—'}</div>
            <div class="kpi-sub mono">EX ${activeQuarter.snapshot.experian} · EQ ${activeQuarter.snapshot.equifax} · TU ${activeQuarter.snapshot.transunion}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Revolving Utilization</div>
            <div class="kpi-val mono">${activeQuarter.snapshot.cardUtilization.toFixed(1)}%</div>
            <div class="kpi-sub mono">${formatCurrency(activeQuarter.snapshot.cardBalance)} / ${formatCurrency(activeQuarter.snapshot.cardLimit)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Debt Footprint</div>
            <div class="kpi-val mono">${formatCurrency(activeQuarter.snapshot.totalDebt)}</div>
            <div class="kpi-sub">${activeQuarter.qoqDebtDelta !== null ? `${formatSignedCurrency(activeQuarter.qoqDebtDelta)} QoQ` : 'Baseline quarter'}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Monthly DTI Ratio</div>
            <div class="kpi-val mono">${activeQuarter.snapshot.dti.toFixed(1)}%</div>
            <div class="kpi-sub mono">${formatCurrency(activeQuarter.snapshot.monthlyBills)} / ${formatCurrency(activeQuarter.snapshot.monthlyIncome)}</div>
          </div>
        </div>

        ${
          trendPoints.length >= 2
            ? `
          <div class="block-heading">
            <h3>Tri-Bureau Average FICO 8 Trajectory</h3>
            <span>Last ${trendPoints.length} saved reporting months</span>
          </div>
          ${buildPrintSvgChart(trendPoints)}
        `
            : ''
        }

        <div class="block-heading">
          <h3>Saved Quarterly Reviews Archive</h3>
          <span>${quarterlyReviews.length} calendar quarters recorded</span>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="text-align:left;">Quarter</th>
              <th style="text-align:left;">Coverage</th>
              <th style="text-align:right;">Avg FICO 8</th>
              <th style="text-align:right;">QoQ Shift</th>
              <th style="text-align:right;">Util %</th>
              <th style="text-align:right;">Total Debt</th>
              <th style="text-align:right;">Standing</th>
            </tr>
          </thead>
          <tbody>
            ${quarterlyReviews
              .map(
                (q) => `
              <tr style="${q.quarterKey === activeQuarter.quarterKey ? 'background:#eff6ff;' : ''}">
                <td><strong>${escapeHtml(q.label)}${q.quarterKey === activeQuarter.quarterKey ? ' (Active)' : ''}</strong></td>
                <td>${escapeHtml(q.rangeLabel)} (${q.monthsIncluded.length}/3 mo)</td>
                <td class="num mono"><strong>${q.snapshot.avgFico8 || '—'}</strong></td>
                <td class="num">${q.qoqScoreDelta !== null ? deltaSpan(q.qoqScoreDelta, formatSignedNumber(q.qoqScoreDelta, ' pts'), true) : '<span style="color:#64748b;">Baseline</span>'}</td>
                <td class="num mono">${q.snapshot.cardUtilization.toFixed(1)}%</td>
                <td class="num mono">${formatCurrency(q.snapshot.totalDebt)}</td>
                <td class="num" style="color:#0D47A1;font-weight:700;">${escapeHtml(q.standing)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>

        ${comparisonsHtml}

        <div class="disclaimer">
          <strong>DISCLAIMER &amp; ADVISORY NOTICE:</strong> This Quarterly Credit Review Report is compiled deterministically from the monthly credit scores, revolving accounts, loan balances, and income data saved in What's My Credit Worth. All comparisons, pros, cons, wins, losses, and future recommendations are provided strictly for personal educational and strategic credit planning purposes and do not constitute formal credit repair, legal, tax, or underwriting advice.
        </div>
      </body>
    </html>
  `;

  // Mount in a hidden same-origin iframe to print cleanly without popups or app chrome
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  // Allow layout/SVG paint before opening the print dialog
  setTimeout(triggerPrint, 250);
}
