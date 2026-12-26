import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { extractReviewIssues } from '@/lib/analytics';
import { buildSourceHash } from '@/lib/csv-import';
import { isValidEmail } from '@/lib/utils';
import type { Review } from '@/lib/types';

interface IncomingImportRow {
  rowNumber: number;
  customer_name?: string | null;
  customer_email?: string | null;
  comment: string;
  rating: number;
  created_at: string;
  category_ratings?: Record<string, number> | null;
  business_category?: string | null;
  source_hash?: string;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const {
      business_id,
      filename,
      mapping_mode,
      column_mapping,
      rows,
    }: {
      business_id?: string;
      filename?: string;
      mapping_mode?: 'ai' | 'manual' | 'deterministic';
      column_mapping?: Record<string, string>;
      rows?: IncomingImportRow[];
    } = body;

    if (!business_id || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { error: 'Missing business_id or rows to import.' },
        { status: 400 }
      );
    }

    // Verify ownership strictly
    const { data: business, error: bizErr } = await supabase
      .from('businesses')
      .select('id, name, owner_id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (bizErr || !business) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 403 });
    }

    // Fetch existing reviews for duplicate detection scoped to this business only
    const { data: existingReviews } = await supabase
      .from('reviews')
      .select('id, comment, rating, created_at, customer_email, customer_name, source_hash')
      .eq('business_id', business_id)
      .limit(5000);

    const existingHashSet = new Set<string>();
    for (const ex of existingReviews || []) {
      const exRec = ex as Partial<Review> & { source_hash?: string | null };
      if (exRec.source_hash) existingHashSet.add(exRec.source_hash);
      existingHashSet.add(
        buildSourceHash({
          comment: exRec.comment || '',
          rating: Number(exRec.rating) || 3,
          created_at: exRec.created_at || '',
          customer_email: exRec.customer_email || null,
          customer_name: exRec.customer_name || null,
        })
      );
    }

    const batchId = crypto.randomUUID();
    const validInserts: Array<Record<string, unknown>> = [];
    const fallbackInserts: Array<Record<string, unknown>> = [];
    const importedIds: string[] = [];
    let duplicateCount = 0;
    let skippedInvalidCount = 0;
    const rowErrors: string[] = [];

    for (const r of rows.slice(0, 2000)) {
      const rating = Number(r.rating);
      const comment = typeof r.comment === 'string' ? r.comment.trim().slice(0, 5000) : '';
      if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 3) {
        skippedInvalidCount++;
        rowErrors.push(`Row ${r.rowNumber}: Invalid rating or review text.`);
        continue;
      }

      const cleanEmail =
        typeof r.customer_email === 'string' && isValidEmail(r.customer_email)
          ? r.customer_email.trim().toLowerCase()
          : null;
      const cleanName =
        typeof r.customer_name === 'string' && r.customer_name.trim()
          ? r.customer_name.trim().slice(0, 100)
          : null;

      const createdAt =
        r.created_at && !Number.isNaN(new Date(r.created_at).getTime())
          ? new Date(r.created_at).toISOString()
          : new Date().toISOString();

      const sourceHash =
        r.source_hash ||
        buildSourceHash({
          comment,
          rating,
          created_at: createdAt,
          customer_email: cleanEmail,
          customer_name: cleanName,
        });

      if (existingHashSet.has(sourceHash)) {
        duplicateCount++;
        continue;
      }
      existingHashSet.add(sourceHash);

      const sentiment: 'positive' | 'neutral' | 'negative' =
        rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative';

      const cleanCategories: Record<string, number> = {};
      if (r.category_ratings && typeof r.category_ratings === 'object') {
        for (const [k, v] of Object.entries(r.category_ratings)) {
          const score = Number(v);
          if (k.trim() && Number.isInteger(score) && score >= 1 && score <= 5) {
            cleanCategories[k.trim().slice(0, 60)] = score;
          }
        }
      }

      const reviewId = crypto.randomUUID();
      const dummyReview: Review = {
        id: reviewId,
        business_id,
        customer_name: cleanName,
        rating,
        comment,
        sentiment,
        source: 'csv_import',
        category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
        created_at: createdAt,
      };
      const detectedIssues = extractReviewIssues(dummyReview);
      const urgency: 'low' | 'medium' | 'high' | 'critical' =
        rating === 1 ? 'critical' : rating === 2 ? 'high' : rating === 3 ? 'medium' : 'low';

      importedIds.push(reviewId);

      validInserts.push({
        id: reviewId,
        business_id,
        customer_name: cleanName,
        customer_email: cleanEmail,
        rating,
        comment,
        sentiment,
        source: 'csv_import',
        category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
        custom_answers: r.business_category ? { imported_category: r.business_category } : null,
        detected_issues: detectedIssues.length > 0 ? detectedIssues : null,
        urgency,
        import_batch_id: batchId,
        source_hash: sourceHash,
        created_at: createdAt,
      });

      fallbackInserts.push({
        id: reviewId,
        business_id,
        customer_name: cleanName,
        customer_email: cleanEmail,
        rating,
        comment,
        sentiment,
        source: 'csv_import',
        category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
        created_at: createdAt,
      });
    }

    // Batch insert (50 per batch) handling partial failures gracefully
    const batchSize = 50;
    let importedCount = 0;
    const failedBatches: string[] = [];

    for (let i = 0; i < validInserts.length; i += batchSize) {
      const sliceFull = validInserts.slice(i, i + batchSize);
      const sliceFallback = fallbackInserts.slice(i, i + batchSize);

      let { error: insertErr } = await supabase.from('reviews').insert(sliceFull);

      if (
        insertErr &&
        (insertErr.message?.includes('import_batch_id') ||
          insertErr.message?.includes('source_hash') ||
          insertErr.message?.includes('detected_issues') ||
          insertErr.message?.includes('urgency') ||
          insertErr.message?.includes('custom_answers'))
      ) {
        const retry = await supabase.from('reviews').insert(sliceFallback);
        insertErr = retry.error;
      }

      if (insertErr) {
        failedBatches.push(insertErr.message);
      } else {
        importedCount += sliceFull.length;
      }
    }

    // Record import history & in-app notification best-effort
    if (importedCount > 0) {
      await supabase
        .from('csv_imports')
        .insert({
          id: batchId,
          business_id,
          filename: (filename || 'reviews.csv').slice(0, 200),
          total_rows: rows.length,
          imported_count: importedCount,
          skipped_count: skippedInvalidCount,
          duplicate_count: duplicateCount,
          mapping_mode: mapping_mode || 'manual',
          column_mapping: column_mapping || {},
        })
        .then(() => undefined, () => undefined);

      const negImported = validInserts.filter((v) => Number(v.rating) <= 2).length;
      await supabase
        .from('notifications')
        .insert({
          business_id,
          type: 'csv_import',
          title: `Imported ${importedCount} reviews from CSV`,
          message:
            negImported > 0
              ? `Batch "${filename || 'CSV'}" imported ${importedCount} reviews (${negImported} low-rated reviews need attention).`
              : `Batch "${filename || 'CSV'}" imported ${importedCount} reviews into ${business.name}.`,
          link: '/reviews',
        })
        .then(() => undefined, () => undefined);
    }

    return NextResponse.json({
      success: importedCount > 0 || (validInserts.length === 0 && duplicateCount > 0),
      batchId,
      importedCount,
      duplicateCount,
      skippedInvalidCount,
      failedBatchCount: failedBatches.length,
      errors: [...rowErrors.slice(0, 10), ...failedBatches],
      importedIds: importedCount > 0 ? importedIds.slice(0, importedCount) : [],
    });
  } catch (err) {
    console.error('CSV import POST error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
