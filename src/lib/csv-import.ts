import { isValidEmail } from '@/lib/utils';

export type CsvTargetField =
  | 'skip'
  | 'customer_name'
  | 'customer_email'
  | 'review_text'
  | 'overall_rating'
  | 'review_date'
  | 'business_category'
  | 'food_rating'
  | 'service_rating'
  | 'product_quality_rating'
  | 'ambience_rating'
  | 'cleanliness_rating'
  | 'extra_category';

export const CSV_TARGET_FIELD_OPTIONS: Array<{
  value: CsvTargetField;
  label: string;
  categoryName?: string;
}> = [
  { value: 'skip', label: 'Skip / Ignore Column' },
  { value: 'review_text', label: 'Review Text (Comment)' },
  { value: 'overall_rating', label: 'Overall Rating (1–5)' },
  { value: 'customer_name', label: 'Customer Name' },
  { value: 'customer_email', label: 'Customer Email' },
  { value: 'review_date', label: 'Review Date' },
  { value: 'business_category', label: 'Business Category / Tag' },
  { value: 'food_rating', label: 'Food Rating (1–5)', categoryName: 'Food Quality' },
  { value: 'service_rating', label: 'Service Rating (1–5)', categoryName: 'Service' },
  { value: 'product_quality_rating', label: 'Product Quality Rating (1–5)', categoryName: 'Product Quality' },
  { value: 'ambience_rating', label: 'Ambience Rating (1–5)', categoryName: 'Ambience' },
  { value: 'cleanliness_rating', label: 'Cleanliness Rating (1–5)', categoryName: 'Cleanliness' },
  { value: 'extra_category', label: 'Additional Category Rating (1–5)' },
];

export const SAMPLE_CSV_TEMPLATE = `customer_name,customer_email,review_text,overall_rating,review_date,food_rating,service_rating,ambience_rating
Ali,ali@example.com,"Excellent food and friendly staff",5,2026-12-01,5,5,4
Sara,sara@example.com,"Service was slow",2,2026-12-02,4,2,3
Ahmed,ahmed@example.com,"Good experience overall",4,2026-12-03,4,4,4
`;

export const MAX_CSV_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CSV_ROWS = 2000;

export function validateCsvFileMeta(file: File): string | null {
  const nameLower = file.name.toLowerCase();
  if (!nameLower.endsWith('.csv')) {
    return 'Only .csv files are accepted. Please upload a valid CSV file.';
  }
  if (file.size === 0) {
    return 'The uploaded CSV file is empty.';
  }
  if (file.size > MAX_CSV_FILE_SIZE_BYTES) {
    return 'CSV file exceeds the 5 MB size limit.';
  }
  return null;
}

export function checkSafeCsvText(text: string): string | null {
  if (!text || !text.trim()) {
    return 'The uploaded CSV file contains no text.';
  }
  if (text.includes('\u0000')) {
    return 'Invalid file encoding or binary content detected.';
  }
  const head = text.slice(0, 64).trimStart();
  if (head.startsWith('MZ') || head.startsWith('PK\u0003\u0004') || head.startsWith('%PDF-')) {
    return 'Unsafe or non-CSV binary file signature detected.';
  }
  // Check replacement character ratio for broken encoding
  const sample = text.slice(0, 4000);
  const badChars = (sample.match(/\uFFFD/g) || []).length;
  if (badChars > 10 && badChars / sample.length > 0.05) {
    return 'Unsupported file encoding detected. Please save your CSV as UTF-8.';
  }
  return null;
}

/**
 * RFC-4180 compatible CSV parser supporting quoted commas, escaped quotes, and multiline fields.
 */
export function parseCsvString(rawInput: string): {
  headers: string[];
  rows: string[][];
  malformedRowIndices: number[];
} {
  const input = rawInput.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((c) => c !== '')) records.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((c) => c !== '')) records.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) records.push(row);
  }

  if (records.length === 0) {
    return { headers: [], rows: [], malformedRowIndices: [] };
  }

  const headers = records[0].map((h, idx) => h || `Column_${idx + 1}`);
  const dataRows = records.slice(1, MAX_CSV_ROWS + 1);
  const malformedRowIndices: number[] = [];

  dataRows.forEach((r, idx) => {
    if (r.length !== headers.length) {
      malformedRowIndices.push(idx + 2); // 1-based CSV line number
    }
  });

  return { headers, rows: dataRows, malformedRowIndices };
}

const DETERMINISTIC_HEADER_RULES: Array<{ field: CsvTargetField; patterns: RegExp[] }> = [
  {
    field: 'review_text',
    patterns: [
      /^review[_\s-]*text$/i,
      /^customer[_\s-]*review$/i,
      /^(review|feedback|comment|comments|message|notes|description|body|text)$/i,
      /review.*(text|comment|body)/i,
    ],
  },
  {
    field: 'overall_rating',
    patterns: [
      /^overall[_\s-]*rating$/i,
      /^(rating|stars|score|star[_\s-]*rating|overall)$/i,
    ],
  },
  {
    field: 'customer_name',
    patterns: [
      /^customer[_\s-]*name$/i,
      /^(customer|name|client|client[_\s-]*name|author|reviewer|guest)$/i,
    ],
  },
  {
    field: 'customer_email',
    patterns: [
      /^customer[_\s-]*email$/i,
      /^(email|e-mail|client[_\s-]*email|mail|contact[_\s-]*email)$/i,
    ],
  },
  {
    field: 'review_date',
    patterns: [
      /^review[_\s-]*(date|time)$/i,
      /^(date|created[_\s-]*at|timestamp|submitted[_\s-]*at|time)$/i,
    ],
  },
  {
    field: 'food_rating',
    patterns: [/food/i, /taste/i, /meal/i, /dish/i],
  },
  {
    field: 'service_rating',
    patterns: [/service/i, /staff/i, /wait/i, /hospitality/i],
  },
  {
    field: 'product_quality_rating',
    patterns: [/product/i, /item[_\s-]*quality/i],
  },
  {
    field: 'ambience_rating',
    patterns: [/ambien/i, /atmosphere/i, /decor/i, /environment/i],
  },
  {
    field: 'cleanliness_rating',
    patterns: [/clean/i, /hygiene/i, /sanitation/i],
  },
  {
    field: 'business_category',
    patterns: [/^(business[_\s-]*)?category$/i, /^niche$/i, /^department$/i, /^branch$/i],
  },
];

export function suggestDeterministicMapping(
  headers: string[],
  sampleRows: string[][]
): Record<string, CsvTargetField> {
  const mapping: Record<string, CsvTargetField> = {};
  const usedSingletons = new Set<CsvTargetField>();

  headers.forEach((header, colIdx) => {
    const clean = header.trim();
    let matched: CsvTargetField = 'skip';

    for (const rule of DETERMINISTIC_HEADER_RULES) {
      if (rule.patterns.some((rx) => rx.test(clean))) {
        if (
          ['review_text', 'overall_rating', 'customer_name', 'customer_email', 'review_date', 'business_category'].includes(
            rule.field
          ) &&
          usedSingletons.has(rule.field)
        ) {
          continue;
        }
        matched = rule.field;
        usedSingletons.add(rule.field);
        break;
      }
    }

    // Value-based inference if header was ambiguous
    if (matched === 'skip' && sampleRows.length > 0) {
      const vals = sampleRows.map((r) => (r[colIdx] || '').trim()).filter(Boolean);
      if (vals.length > 0) {
        if (vals.every((v) => isValidEmail(v)) && !usedSingletons.has('customer_email')) {
          matched = 'customer_email';
          usedSingletons.add('customer_email');
        } else if (
          vals.every((v) => /^[1-5](\.0+)?$/.test(v)) &&
          !usedSingletons.has('overall_rating') &&
          /rat|star|score/i.test(clean)
        ) {
          matched = 'overall_rating';
          usedSingletons.add('overall_rating');
        }
      }
    }

    mapping[header] = matched;
  });

  return mapping;
}

export interface NormalizedCsvReview {
  rowNumber: number;
  customer_name: string | null;
  customer_email: string | null;
  comment: string;
  rating: number;
  created_at: string;
  category_ratings: Record<string, number> | null;
  business_category: string | null;
  source_hash: string;
  warnings: string[];
  isValid: boolean;
  errorReason?: string;
  isDuplicateInFile: boolean;
}

function parseRatingValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\/5|stars?|★/gi, '').trim();
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
}

function parseReviewDate(raw: string | undefined): { iso: string; valid: boolean } {
  if (!raw || !raw.trim()) {
    return { iso: new Date().toISOString(), valid: false };
  }
  const trimmed = raw.trim();
  // Support YYYY-MM-DD cleanly
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T12:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return { iso: d.toISOString(), valid: true };
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 2000 && d.getFullYear() <= 2100) {
    return { iso: d.toISOString(), valid: true };
  }
  return { iso: new Date().toISOString(), valid: false };
}

export function buildSourceHash(input: {
  comment: string;
  rating: number;
  created_at: string;
  customer_email: string | null;
  customer_name: string | null;
}): string {
  const day = input.created_at.slice(0, 10);
  const raw = `${input.comment.toLowerCase().trim()}|${input.rating}|${day}|${
    input.customer_email || input.customer_name || ''
  }`.toLowerCase();

  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `csv_${(hash >>> 0).toString(16)}`;
}

export function normalizeAndValidateCsvRows(
  headers: string[],
  rows: string[][],
  mapping: Record<string, CsvTargetField>
): {
  records: NormalizedCsvReview[];
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateInFileRows: number;
    missingOptionalRows: number;
  };
} {
  const seenHashes = new Set<string>();
  const records: NormalizedCsvReview[] = [];
  let validRows = 0;
  let invalidRows = 0;
  let duplicateInFileRows = 0;
  let missingOptionalRows = 0;

  rows.forEach((cells, idx) => {
    const rowNumber = idx + 2;
    const warnings: string[] = [];
    let customerName: string | null = null;
    let customerEmail: string | null = null;
    let rawComment = '';
    let rawRating: string | undefined;
    let rawDate: string | undefined;
    let businessCategory: string | null = null;
    const categoryRatings: Record<string, number> = {};

    if (cells.length !== headers.length) {
      warnings.push(`Row has ${cells.length} column(s), expected ${headers.length}`);
    }

    headers.forEach((header, colIdx) => {
      const target = mapping[header] || 'skip';
      const val = (cells[colIdx] || '').trim();
      if (!val || target === 'skip') return;

      switch (target) {
        case 'customer_name':
          customerName = val.slice(0, 100);
          break;
        case 'customer_email':
          if (isValidEmail(val)) {
            customerEmail = val.toLowerCase();
          } else {
            warnings.push(`Invalid email "${val}" ignored`);
          }
          break;
        case 'review_text':
          rawComment = val.slice(0, 5000);
          break;
        case 'overall_rating':
          rawRating = val;
          break;
        case 'review_date':
          rawDate = val;
          break;
        case 'business_category':
          businessCategory = val.slice(0, 60);
          break;
        case 'food_rating': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings['Food Quality'] = n;
          else warnings.push(`Invalid Food Rating "${val}"`);
          break;
        }
        case 'service_rating': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings['Service'] = n;
          else warnings.push(`Invalid Service Rating "${val}"`);
          break;
        }
        case 'product_quality_rating': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings['Product Quality'] = n;
          else warnings.push(`Invalid Product Quality Rating "${val}"`);
          break;
        }
        case 'ambience_rating': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings['Ambience'] = n;
          else warnings.push(`Invalid Ambience Rating "${val}"`);
          break;
        }
        case 'cleanliness_rating': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings['Cleanliness'] = n;
          else warnings.push(`Invalid Cleanliness Rating "${val}"`);
          break;
        }
        case 'extra_category': {
          const n = parseRatingValue(val);
          if (n !== null) categoryRatings[header.slice(0, 60)] = n;
          break;
        }
      }
    });

    const parsedRating = parseRatingValue(rawRating);
    const hasValidText = rawComment.trim().length >= 3;
    const hasValidRating = parsedRating !== null;

    let isValid = true;
    let errorReason: string | undefined;

    if (!hasValidText && !hasValidRating) {
      isValid = false;
      errorReason = 'Missing both review text and a valid rating (1–5).';
    } else if (rawRating !== undefined && rawRating !== '' && !hasValidRating) {
      isValid = false;
      errorReason = `Invalid rating "${rawRating}" (must be 1 to 5).`;
    }

    const finalRating = parsedRating ?? 3;
    const finalComment = hasValidText ? rawComment.trim() : `Customer rated ${finalRating} out of 5 stars.`;

    const parsedDate = parseReviewDate(rawDate);
    if (rawDate && !parsedDate.valid) {
      warnings.push(`Unrecognized date "${rawDate}" — defaulted to import date`);
    }
    if (!customerName) warnings.push('Missing customer name');
    if (!rawDate) warnings.push('Missing review date');

    if (warnings.length > 0 && isValid) {
      missingOptionalRows++;
    }

    const sourceHash = buildSourceHash({
      comment: finalComment,
      rating: finalRating,
      created_at: parsedDate.iso,
      customer_email: customerEmail,
      customer_name: customerName,
    });

    const isDuplicateInFile = isValid && seenHashes.has(sourceHash);
    if (isValid && !isDuplicateInFile) {
      seenHashes.add(sourceHash);
      validRows++;
    } else if (isDuplicateInFile) {
      duplicateInFileRows++;
      errorReason = 'Duplicate row within CSV file.';
    } else {
      invalidRows++;
    }

    records.push({
      rowNumber,
      customer_name: customerName,
      customer_email: customerEmail,
      comment: finalComment,
      rating: finalRating,
      created_at: parsedDate.iso,
      category_ratings: Object.keys(categoryRatings).length > 0 ? categoryRatings : null,
      business_category: businessCategory,
      source_hash: sourceHash,
      warnings,
      isValid: isValid && !isDuplicateInFile,
      errorReason,
      isDuplicateInFile,
    });
  });

  return {
    records,
    summary: {
      totalRows: rows.length,
      validRows,
      invalidRows,
      duplicateInFileRows,
      missingOptionalRows,
    },
  };
}
