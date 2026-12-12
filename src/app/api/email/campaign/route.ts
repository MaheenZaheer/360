import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sendEmailViaResend, isValidEmail } from '@/lib/email/resend';
import { buildCustomMessageEmail, buildReportDeliveryEmail } from '@/lib/email/templates';
import { generateEvaluationPdfBase64 } from '@/lib/reports/pdf-generator';
import { computeReviewSummaryStats } from '@/lib/analytics';
import type { AnalysisData, Business, Review } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const body = await request.json();
    const {
      business_id,
      campaign_type,
      recipients,
      subject,
      message,
      start_date,
      end_date,
      period_label,
    } = body;

    if (!business_id || !Array.isArray(recipients) || recipients.length === 0) {
      return NextResponse.json(
        { error: 'Please provide business_id and at least one recipient email.' },
        { status: 400 }
      );
    }

    const cleanRecipients: string[] = Array.from(
      new Set(
        recipients
          .map((e: unknown) => String(e || '').trim().toLowerCase())
          .filter((e: string) => isValidEmail(e))
      )
    ).slice(0, 50);

    if (cleanRecipients.length === 0) {
      return NextResponse.json({ error: 'No valid recipient email addresses found.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 404 });
    }

    const biz = business as Business;
    let emailPayload: { subject: string; html: string; text: string };
    let attachments: Array<{ filename: string; content: string }> | undefined;
    let reportCount = 0;

    if (campaign_type === 'report_delivery') {
      const startIso = start_date
        ? new Date(`${start_date}T00:00:00.000Z`).toISOString()
        : new Date(Date.now() - 30 * 86400 * 1000).toISOString();
      const endIso = end_date
        ? new Date(`${end_date}T23:59:59.999Z`).toISOString()
        : new Date().toISOString();
      const label = period_label || `${startIso.slice(0, 10)} to ${endIso.slice(0, 10)}`;

      const [revRes, anRes] = await Promise.all([
        supabase
          .from('reviews')
          .select('*')
          .eq('business_id', business_id)
          .gte('created_at', startIso)
          .lte('created_at', endIso)
          .order('created_at', { ascending: false }),
        supabase
          .from('analysis_results')
          .select('*')
          .eq('business_id', business_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const reviews = (revRes.data as Review[]) || [];
      reportCount = reviews.length;
      const analysis = (anRes.data?.result as AnalysisData) || null;
      const stats = computeReviewSummaryStats(reviews);

      const pdfBase64 = generateEvaluationPdfBase64({
        business: biz,
        reviews,
        analysis,
        periodLabel: label,
        startDate: startIso.slice(0, 10),
        endDate: endIso.slice(0, 10),
      });

      attachments = [
        {
          filename: `${biz.slug || 'business'}-report-${startIso.slice(0, 10)}.pdf`,
          content: pdfBase64,
        },
      ];

      emailPayload = buildReportDeliveryEmail({
        businessName: biz.name,
        periodLabel: label,
        totalReviews: stats.total,
        averageRating: stats.averageRating,
        positiveCount: stats.positive,
        neutralCount: stats.neutral,
        negativeCount: stats.negative,
        unresolvedCount: stats.unresolved,
        customMessage: typeof message === 'string' ? message : undefined,
      });

      if (subject && typeof subject === 'string' && subject.trim()) {
        emailPayload.subject = subject.trim();
      }
    } else {
      if (!subject?.trim() || !message?.trim()) {
        return NextResponse.json(
          { error: 'Subject and message body are required.' },
          { status: 400 }
        );
      }
      emailPayload = buildCustomMessageEmail({
        businessName: biz.name,
        subject: subject.trim(),
        message: message.trim(),
        contactEmail: biz.contact_email || biz.reply_to_email || null,
        website: biz.website || null,
      });
    }

    // Create campaign record best-effort
    let campaignId: string | undefined;
    try {
      const { data: camp } = await supabase
        .from('email_campaigns')
        .insert({
          business_id,
          campaign_type: campaign_type === 'report_delivery' ? 'report_delivery' : 'custom_message',
          subject: emailPayload.subject,
          message_body: message?.trim() || 'Report delivery',
          recipients: cleanRecipients,
          report_period_label: period_label || null,
          report_start_date: start_date || null,
          report_end_date: end_date || null,
          status: 'sending',
        })
        .select('id')
        .maybeSingle();
      campaignId = camp?.id;
    } catch {
      // Optional table before migration
    }

    // Send SEPARATE individual email to each recipient so addresses are NEVER exposed to each other
    let sentCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const recipient of cleanRecipients) {
      const result = await sendEmailViaResend({
        supabase,
        businessId: biz.id,
        campaignId: campaignId || null,
        emailType: campaign_type === 'report_delivery' ? 'report_delivery' : 'custom_message',
        to: recipient,
        replyTo: biz.reply_to_email || biz.contact_email || null,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
        attachments,
      });

      if (result.success) sentCount++;
      else {
        failedCount++;
        if (result.error) errors.push(`${recipient}: ${result.error}`);
      }
    }

    const finalStatus =
      sentCount === cleanRecipients.length
        ? 'completed'
        : sentCount > 0
        ? 'partial'
        : 'failed';

    if (campaignId) {
      await supabase
        .from('email_campaigns')
        .update({ sent_count: sentCount, failed_count: failedCount, status: finalStatus })
        .eq('id', campaignId)
        .then(() => undefined, () => undefined);
    }

    if (campaign_type === 'report_delivery') {
      await supabase
        .from('report_history')
        .insert({
          business_id,
          report_type: 'email_delivery',
          period_label: period_label || 'Custom Range',
          period_start: start_date || null,
          period_end: end_date || null,
          review_count: reportCount,
          recipients: cleanRecipients,
          status: sentCount > 0 ? 'sent' : 'failed',
          error_message: errors[0] || null,
        })
        .then(() => undefined, () => undefined);
    }

    return NextResponse.json({
      success: sentCount > 0,
      sentCount,
      failedCount,
      errors,
      message:
        sentCount === cleanRecipients.length
          ? `Successfully sent to ${sentCount} recipient(s).`
          : `Sent to ${sentCount}, failed for ${failedCount}.${errors[0] ? ` (${errors[0]})` : ''}`,
    }, { status: sentCount > 0 ? 200 : 502 });
  } catch (err) {
    console.error('Campaign POST error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
