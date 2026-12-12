import type { Review } from '@/lib/types';
import { extractReviewIssues, getEffectiveSentiment } from '@/lib/analytics';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildReviewsCsvString(
  reviews: Review[],
  businessName: string,
  options?: { includeEmails?: boolean }
): string {
  const includeEmails = options?.includeEmails !== false;

  const headers = [
    'Review ID',
    'Business Name',
    'Customer Name',
    ...(includeEmails ? ['Customer Email'] : []),
    'Review Date',
    'Overall Rating',
    'Category Ratings',
    'Review Text',
    'Sentiment',
    'Detected Issues',
    'AI Summary',
    'Owner Response',
    'Resolution Status',
    'Email Delivery Status',
  ];

  const rows = reviews.map((r) => {
    const categoryText = r.category_ratings
      ? Object.entries(r.category_ratings)
          .map(([k, v]) => `${k}: ${v}/5`)
          .join('; ')
      : '';
    const issuesText = extractReviewIssues(r).join('; ');
    const sentiment = getEffectiveSentiment(r);

    return [
      r.id,
      businessName,
      r.customer_name || 'Anonymous',
      ...(includeEmails ? [r.customer_email || ''] : []),
      new Date(r.created_at).toISOString(),
      r.rating,
      categoryText,
      r.comment,
      sentiment,
      issuesText,
      r.ai_summary || '',
      r.owner_reply || '',
      r.status || 'new',
      r.email_delivery_status || 'not_sent',
    ].map(escapeCsvCell);
  });

  // Include UTF-8 BOM for proper Excel/Sheets rendering of international characters
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((row) => row.join(','))].join('\n');
}

export function downloadReviewsCsv(
  reviews: Review[],
  businessName: string,
  filename: string,
  options?: { includeEmails?: boolean }
): void {
  const csv = buildReviewsCsvString(reviews, businessName, options);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}
