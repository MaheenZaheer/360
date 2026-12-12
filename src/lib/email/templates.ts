// Reusable HTML & plain-text email templates for Feedback360

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[char] || char;
  });
}

function wrapEmailLayout(title: string, bodyHtml: string, businessName: string, footerNote?: string): string {
  const safeBiz = escapeHtml(businessName);
  const safeTitle = escapeHtml(title);
  const safeFooter = escapeHtml(
    footerNote || `Sent on behalf of ${businessName} via Feedback360.`
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:#4f46e5;padding:24px 28px;">
              <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#c7d2fe;font-weight:600;">${safeBiz}</p>
              <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">${safeTitle}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">
              ${safeFooter}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOwnerReplyEmail(params: {
  businessName: string;
  customerName?: string | null;
  originalComment: string;
  rating: number;
  ownerReply: string;
  reviewUrl?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  website?: string | null;
}): { subject: string; html: string; text: string } {
  const name = params.customerName?.trim() || 'Valued Customer';
  const safeName = escapeHtml(name);
  const safeBiz = escapeHtml(params.businessName);
  const safeComment = escapeHtml(params.originalComment);
  const safeReply = escapeHtml(params.ownerReply);
  const stars = '★'.repeat(Math.max(1, Math.min(5, params.rating))) + '☆'.repeat(Math.max(0, 5 - params.rating));

  const contactParts: string[] = [];
  if (params.contactEmail) contactParts.push(`Email: ${escapeHtml(params.contactEmail)}`);
  if (params.contactPhone) contactParts.push(`Phone: ${escapeHtml(params.contactPhone)}`);
  if (params.website) {
    const safeUrl = escapeHtml(params.website);
    contactParts.push(`Website: <a href="${safeUrl}" style="color:#4f46e5;text-decoration:none;">${safeUrl}</a>`);
  }

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Hello ${safeName},</p>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for taking the time to share your experience with <strong>${safeBiz}</strong>. Below is our personal response to your review.
    </p>

    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin-bottom:18px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;">Your Original Review (${stars})</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;white-space:pre-wrap;">${safeComment}</p>
    </div>

    <div style="background:#eef2ff;border:1px solid #c7d2fe;border-left:4px solid #4f46e5;border-radius:10px;padding:16px 18px;margin-bottom:22px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#4338ca;">Response from ${safeBiz}</p>
      <p style="margin:0;font-size:14px;line-height:1.65;color:#1e1b4b;white-space:pre-wrap;">${safeReply}</p>
    </div>

    ${
      params.reviewUrl
        ? `<p style="margin:0 0 22px;"><a href="${escapeHtml(params.reviewUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px;text-decoration:none;">Visit ${safeBiz} Feedback Page</a></p>`
        : ''
    }

    <p style="margin:0 0 6px;font-size:14px;line-height:1.6;color:#334155;">
      We truly appreciate your feedback and look forward to serving you again.
    </p>
    <p style="margin:0;font-size:14px;font-weight:600;color:#0f172a;">Warm regards,<br/>${safeBiz} Team</p>

    ${
      contactParts.length > 0
        ? `<div style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.6;">${contactParts.join(' &nbsp;|&nbsp; ')}</div>`
        : ''
    }
  `;

  const text = [
    `Hello ${name},`,
    '',
    `Thank you for sharing your experience with ${params.businessName}. Below is our response to your review:`,
    '',
    `Your Review (${params.rating}/5):`,
    params.originalComment,
    '',
    `Response from ${params.businessName}:`,
    params.ownerReply,
    '',
    params.contactEmail ? `Contact: ${params.contactEmail}` : '',
    params.contactPhone ? `Phone: ${params.contactPhone}` : '',
    params.website ? `Website: ${params.website}` : '',
    '',
    `Warm regards,`,
    `${params.businessName} Team`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    subject: `${params.businessName} responded to your review`,
    html: wrapEmailLayout(
      'Response to Your Review',
      bodyHtml,
      params.businessName,
      `You are receiving this email because you submitted a review for ${params.businessName} and requested a response. Powered by Feedback360.`
    ),
    text,
  };
}

export function buildCustomMessageEmail(params: {
  businessName: string;
  subject: string;
  message: string;
  contactEmail?: string | null;
  website?: string | null;
}): { subject: string; html: string; text: string } {
  const safeMsg = escapeHtml(params.message);
  const safeBiz = escapeHtml(params.businessName);
  const contactLine = [
    params.contactEmail ? escapeHtml(params.contactEmail) : '',
    params.website ? escapeHtml(params.website) : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const bodyHtml = `
    <div style="font-size:14px;line-height:1.7;color:#1e293b;white-space:pre-wrap;">${safeMsg}</div>
    <p style="margin:24px 0 0;font-size:14px;font-weight:600;color:#0f172a;">Best regards,<br/>${safeBiz}</p>
    ${
      contactLine
        ? `<p style="margin:12px 0 0;font-size:12px;color:#64748b;">${contactLine}</p>`
        : ''
    }
  `;

  return {
    subject: params.subject,
    html: wrapEmailLayout(params.subject, bodyHtml, params.businessName),
    text: `${params.message}\n\nBest regards,\n${params.businessName}`,
  };
}

export function buildReportDeliveryEmail(params: {
  businessName: string;
  periodLabel: string;
  totalReviews: number;
  averageRating: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  unresolvedCount: number;
  customMessage?: string;
}): { subject: string; html: string; text: string } {
  const safeBiz = escapeHtml(params.businessName);
  const safePeriod = escapeHtml(params.periodLabel);
  const safeCustom = params.customMessage?.trim()
    ? `<p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;white-space:pre-wrap;">${escapeHtml(params.customMessage.trim())}</p>`
    : `<p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;">Here is the customer feedback evaluation report for <strong>${safeBiz}</strong> covering <strong>${safePeriod}</strong>. The full formatted PDF report is attached to this email.</p>`;

  const bodyHtml = `
    ${safeCustom}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0 22px;">
      <tr>
        <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;text-align:center;width:25%;">
          <div style="font-size:22px;font-weight:700;color:#0f172a;">${params.totalReviews}</div>
          <div style="font-size:11px;color:#64748b;margin-top:2px;">Total Reviews</div>
        </td>
        <td style="width:8px;"></td>
        <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;text-align:center;width:25%;">
          <div style="font-size:22px;font-weight:700;color:#4f46e5;">${params.averageRating.toFixed(1)}</div>
          <div style="font-size:11px;color:#64748b;margin-top:2px;">Avg Rating</div>
        </td>
        <td style="width:8px;"></td>
        <td style="padding:12px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;text-align:center;width:25%;">
          <div style="font-size:22px;font-weight:700;color:#047857;">${params.positiveCount}</div>
          <div style="font-size:11px;color:#065f46;margin-top:2px;">Positive</div>
        </td>
        <td style="width:8px;"></td>
        <td style="padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;text-align:center;width:25%;">
          <div style="font-size:22px;font-weight:700;color:#b91c1c;">${params.negativeCount}</div>
          <div style="font-size:11px;color:#991b1b;margin-top:2px;">Negative</div>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 8px;font-size:13px;color:#475569;">
      <strong>Neutral:</strong> ${params.neutralCount} &nbsp;&bull;&nbsp;
      <strong>Unresolved:</strong> ${params.unresolvedCount}
    </p>
    <p style="margin:16px 0 0;font-size:13px;color:#64748b;">
      Open the attached PDF for category-wise ratings, customer sentiment breakdown, unresolved complaints, and AI-powered recommendations.
    </p>
  `;

  const text = [
    `${params.businessName} — Customer Review Report (${params.periodLabel})`,
    '',
    params.customMessage?.trim() || 'Attached is your latest Feedback360 evaluation report.',
    '',
    `Total Reviews: ${params.totalReviews}`,
    `Average Rating: ${params.averageRating.toFixed(1)} / 5`,
    `Positive: ${params.positiveCount}`,
    `Neutral: ${params.neutralCount}`,
    `Negative: ${params.negativeCount}`,
    `Unresolved: ${params.unresolvedCount}`,
  ].join('\n');

  return {
    subject: `${params.businessName} — Review Report (${params.periodLabel})`,
    html: wrapEmailLayout(
      `Evaluation Report: ${params.periodLabel}`,
      bodyHtml,
      params.businessName,
      `Scheduled/manual report delivered via Feedback360 for ${params.businessName}.`
    ),
    text,
  };
}

export function buildTestEmail(businessName: string, replyTo?: string | null) {
  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
      Your <strong>Resend</strong> email integration for <strong>${escapeHtml(businessName)}</strong> is working correctly.
    </p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
      Replies and reports will use your verified sender identity${replyTo ? ` with <strong>${escapeHtml(replyTo)}</strong> as the reply-to address.` : '.'}
    </p>
    <p style="margin:16px 0 0;font-size:12px;color:#64748b;">Sent at: ${escapeHtml(new Date().toUTCString())}</p>
  `;

  return {
    subject: `[Feedback360] Test email for ${businessName}`,
    html: wrapEmailLayout('Email Configuration Verified', bodyHtml, businessName),
    text: `Your Resend email integration for ${businessName} is working correctly.`,
  };
}
