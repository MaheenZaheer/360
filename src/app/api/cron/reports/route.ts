import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendEmailViaResend } from '@/lib/email/resend';
import { buildReportDeliveryEmail } from '@/lib/email/templates';
import { generateEvaluationPdfBase64 } from '@/lib/reports/pdf-generator';
import { computeReviewSummaryStats } from '@/lib/analytics';
import type { AnalysisData, Business, Review, ScheduledReport } from '@/lib/types';

function computeNextRunAt(frequency: ScheduledReport['frequency']): string {
  const next = new Date();
  if (frequency === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  else if (frequency === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString();
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { error: 'Unauthorized cron request. Configure CRON_SECRET and send Authorization: Bearer <CRON_SECRET>.' },
      { status: 401 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required for server-side scheduled report execution.' },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: schedules, error } = await supabase
    .from('scheduled_reports')
    .select('*')
    .eq('enabled', true)
    .lte('next_run_at', nowIso)
    .limit(20);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const processed: Array<{ id: string; status: string; sent: number; failed: number }> = [];

  for (const sched of (schedules as ScheduledReport[]) || []) {
    const { data: business } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', sched.business_id)
      .maybeSingle();

    if (!business) continue;
    const biz = business as Business;

    const end = new Date();
    const start = new Date();
    start.setUTCDate(end.getUTCDate() - (sched.period_days || 7));

    const [revRes, anRes] = await Promise.all([
      supabase
        .from('reviews')
        .select('*')
        .eq('business_id', biz.id)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString())
        .order('created_at', { ascending: false }),
      supabase
        .from('analysis_results')
        .select('*')
        .eq('business_id', biz.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const reviews = (revRes.data as Review[]) || [];
    const analysis = (anRes.data?.result as AnalysisData) || null;
    const stats = computeReviewSummaryStats(reviews);
    const label = `${sched.name} (${sched.frequency})`;

    const pdfBase64 = generateEvaluationPdfBase64({
      business: biz,
      reviews,
      analysis,
      periodLabel: label,
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
    });

    const emailContent = buildReportDeliveryEmail({
      businessName: biz.name,
      periodLabel: label,
      totalReviews: stats.total,
      averageRating: stats.averageRating,
      positiveCount: stats.positive,
      neutralCount: stats.neutral,
      negativeCount: stats.negative,
      unresolvedCount: stats.unresolved,
      customMessage: sched.custom_message || undefined,
    });

    let sent = 0;
    let failed = 0;
    let lastError: string | null = null;

    for (const recipient of sched.recipients || []) {
      const res = await sendEmailViaResend({
        supabase,
        businessId: biz.id,
        emailType: 'scheduled_report',
        to: recipient,
        replyTo: biz.reply_to_email || biz.contact_email || null,
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
        attachments: [
          {
            filename: `${biz.slug}-scheduled-report-${end.toISOString().slice(0, 10)}.pdf`,
            content: pdfBase64,
          },
        ],
      });
      if (res.success) sent++;
      else {
        failed++;
        lastError = res.error || 'Send failed';
      }
    }

    const status: ScheduledReport['last_status'] =
      sent === (sched.recipients?.length || 0) && sent > 0
        ? 'success'
        : sent > 0
        ? 'partial'
        : 'failed';

    await supabase
      .from('scheduled_reports')
      .update({
        last_run_at: nowIso,
        next_run_at: computeNextRunAt(sched.frequency),
        last_status: status,
        last_error: lastError,
      })
      .eq('id', sched.id);

    await supabase.from('report_history').insert({
      business_id: biz.id,
      schedule_id: sched.id,
      report_type: 'scheduled_email',
      period_label: label,
      period_start: start.toISOString().slice(0, 10),
      period_end: end.toISOString().slice(0, 10),
      review_count: reviews.length,
      recipients: sched.recipients,
      status: sent > 0 ? 'sent' : 'failed',
      error_message: lastError,
    });

    processed.push({ id: sched.id, status, sent, failed });
  }

  return NextResponse.json({ success: true, processedCount: processed.length, processed });
}
