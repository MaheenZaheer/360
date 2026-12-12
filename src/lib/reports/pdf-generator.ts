import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AnalysisData, Business, Review } from '@/lib/types';
import {
  aggregateCategoryRatings,
  computeReviewSummaryStats,
  detectRepeatedComplaints,
  getEffectiveSentiment,
  isNegativeReview,
  isUnresolvedReview,
} from '@/lib/analytics';

export interface PdfReportInput {
  business: Business;
  reviews: Review[];
  analysis: AnalysisData | null;
  periodLabel: string;
  startDate: string;
  endDate: string;
}

export function buildEvaluationPdfDoc(input: PdfReportInput): jsPDF {
  const { business, reviews, analysis, periodLabel, startDate, endDate } = input;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentW = pageW - margin * 2;

  const stats = computeReviewSummaryStats(reviews);
  const categories = aggregateCategoryRatings(reviews);
  const repeatedIssues = detectRepeatedComplaints(reviews);
  const unresolvedNeg = reviews.filter((r) => isNegativeReview(r) && isUnresolvedReview(r));

  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 50) {
      doc.addPage();
      y = 48;
    }
  };

  // ---------- Header Banner ----------
  doc.setFillColor(79, 70, 229); // indigo-600
  doc.rect(0, 0, pageW, 108, 'F');

  doc.setTextColor(199, 210, 254);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('FEEDBACK360  •  CUSTOMER REVIEW EVALUATION REPORT', margin, 34);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text(business.name || 'Business Report', margin, 64);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(224, 231, 255);
  doc.text(
    `Period: ${periodLabel} (${startDate} to ${endDate})    |    Generated: ${new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })}`,
    margin,
    88
  );

  y = 132;

  // ---------- KPI Cards ----------
  const kpis = [
    { label: 'Total Reviews', value: String(stats.total), color: [15, 23, 42] as [number, number, number] },
    { label: 'Average Rating', value: `${stats.averageRating.toFixed(1)} / 5`, color: [79, 70, 229] as [number, number, number] },
    { label: 'Positive', value: `${stats.positive} (${stats.positivePercent}%)`, color: [5, 150, 105] as [number, number, number] },
    { label: 'Negative', value: `${stats.negative} (${stats.negativePercent}%)`, color: [220, 38, 38] as [number, number, number] },
  ];

  const cardGap = 10;
  const cardW = (contentW - cardGap * 3) / 4;
  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardW, 56, 6, 6, 'FD');

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label.toUpperCase(), x + 10, y + 18);

    doc.setFontSize(14);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.value, x + 10, y + 42);
  });

  y += 74;

  // Sub-KPI line
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Neutral: ${stats.neutral} (${stats.neutralPercent}%)   •   Unresolved: ${stats.unresolved}   •   Replies Pending: ${stats.replyPending}   •   Email Delivery Failures: ${stats.emailFailed}`,
    margin,
    y
  );
  y += 22;

  // ---------- Sentiment Distribution Visual Bar ----------
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Sentiment Distribution', margin, y);
  y += 10;

  if (stats.total > 0) {
    const barH = 16;
    const posW = (stats.positive / stats.total) * contentW;
    const neuW = (stats.neutral / stats.total) * contentW;
    const negW = Math.max(0, contentW - posW - neuW);

    if (posW > 0) {
      doc.setFillColor(16, 185, 129);
      doc.rect(margin, y, posW, barH, 'F');
    }
    if (neuW > 0) {
      doc.setFillColor(245, 158, 11);
      doc.rect(margin + posW, y, neuW, barH, 'F');
    }
    if (negW > 0) {
      doc.setFillColor(239, 68, 68);
      doc.rect(margin + posW + neuW, y, negW, barH, 'F');
    }
    y += 26;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Green: Positive (${stats.positivePercent}%)   |   Amber: Neutral (${stats.neutralPercent}%)   |   Red: Negative (${stats.negativePercent}%)`,
      margin,
      y
    );
  } else {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('No reviews recorded during this reporting period.', margin, y + 6);
  }
  y += 24;

  // ---------- AI Executive Summary & Insights ----------
  if (analysis?.summary) {
    ensureSpace(80);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('AI Sentiment Analysis & Executive Summary', margin, y);
    y += 14;

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(analysis.summary, contentW - 20);
    const boxH = lines.length * 13 + 18;
    doc.setFillColor(238, 242, 255);
    doc.setDrawColor(199, 210, 254);
    doc.roundedRect(margin, y - 6, contentW, boxH, 5, 5, 'FD');
    doc.text(lines, margin + 10, y + 10);
    y += boxH + 14;
  }

  // ---------- Category-wise Ratings ----------
  if (categories.length > 0) {
    ensureSpace(120);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Category-wise Ratings', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Category', 'Average Rating', 'Responses', 'Low Ratings (≤2★)']],
      body: categories.map((c) => [
        c.category,
        `${c.average.toFixed(2)} / 5`,
        String(c.count),
        String(c.lowCount),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [79, 70, 229], fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 22;
  }

  // ---------- Most Frequently Mentioned Issues ----------
  if (repeatedIssues.length > 0) {
    ensureSpace(100);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Common Customer Complaints & Issues', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Issue Category', 'Mentions', 'Unresolved']],
      body: repeatedIssues.slice(0, 10).map((i) => [
        i.issue,
        String(i.count),
        String(i.unresolvedCount),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [220, 38, 38], fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 22;
  }

  // ---------- Strengths & Recommendations ----------
  const hasStrengths = Boolean(analysis?.strengths?.length);
  const hasConcerns = Boolean(analysis?.key_concerns?.length);
  const hasRecs = Boolean(analysis?.recommendations?.length);

  if (hasStrengths || hasConcerns || hasRecs) {
    ensureSpace(100);
    const sectionRows: Array<[string, string]> = [];
    if (analysis?.strengths) {
      for (const s of analysis.strengths.slice(0, 6)) sectionRows.push(['Appreciated Feature', s]);
    }
    if (analysis?.key_concerns) {
      for (const c of analysis.key_concerns.slice(0, 6)) sectionRows.push(['Key Concern', c]);
    }
    if (analysis?.recommendations) {
      for (const rec of analysis.recommendations.slice(0, 6)) sectionRows.push(['Actionable Recommendation', rec]);
    }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('AI Insights, Strengths & Actionable Recommendations', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Type', 'Insight']],
      body: sectionRows,
      theme: 'striped',
      headStyles: { fillColor: [51, 65, 85], fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      columnStyles: { 0: { cellWidth: 145, fontStyle: 'bold' } },
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 22;
  }

  // ---------- Unresolved Complaints ----------
  if (unresolvedNeg.length > 0) {
    ensureSpace(100);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text(`Unresolved Negative Complaints (${unresolvedNeg.length})`, margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Date', 'Customer', 'Rating', 'Feedback']],
      body: unresolvedNeg.slice(0, 12).map((r) => [
        new Date(r.created_at).toLocaleDateString('en-US'),
        r.customer_name || 'Anonymous',
        `${r.rating} ★`,
        r.comment.slice(0, 180),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [185, 28, 28], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 0: { cellWidth: 68 }, 1: { cellWidth: 85 }, 2: { cellWidth: 46 } },
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 22;
  }

  // ---------- Representative Customer Feedback ----------
  if (reviews.length > 0) {
    ensureSpace(100);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Representative Customer Feedback', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Date', 'Customer', 'Rating', 'Sentiment', 'Status', 'Comment']],
      body: reviews.slice(0, 20).map((r) => [
        new Date(r.created_at).toLocaleDateString('en-US'),
        r.customer_name || 'Anonymous',
        `${r.rating}★`,
        getEffectiveSentiment(r),
        r.status || 'new',
        r.comment.slice(0, 140),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [79, 70, 229], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
      margin: { left: margin, right: margin },
    });
  }

  // ---------- Footer Page Numbers ----------
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Feedback360 Report — ${business.name}   |   Page ${i} of ${totalPages}   |   Data sourced strictly from verified database records.`,
      margin,
      pageH - 22
    );
  }

  return doc;
}

export function downloadEvaluationPdf(input: PdfReportInput, filename: string): void {
  const doc = buildEvaluationPdfDoc(input);
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function generateEvaluationPdfBase64(input: PdfReportInput): string {
  const doc = buildEvaluationPdfDoc(input);
  const dataUri = doc.output('datauristring');
  const idx = dataUri.indexOf('base64,');
  return idx !== -1 ? dataUri.slice(idx + 7) : dataUri;
}
