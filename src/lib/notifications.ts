import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificationType } from '@/lib/types';
import { sendWebPushToBusiness } from '@/lib/push';

export async function createBusinessNotification(params: {
  supabase: SupabaseClient;
  businessId: string;
  reviewId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
  sendPush?: boolean;
}): Promise<void> {
  try {
    await params.supabase.from('notifications').insert({
      business_id: params.businessId,
      review_id: params.reviewId || null,
      type: params.type,
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 500),
      link: params.link || '/dashboard',
      is_read: false,
      metadata: params.metadata || {},
    });
  } catch {
    // Gracefully tolerate missing notifications table before migration 002
  }

  if (params.sendPush) {
    try {
      await sendWebPushToBusiness({
        supabase: params.supabase,
        businessId: params.businessId,
        title: params.title,
        body: params.message,
        url: params.link || '/dashboard',
        tag: `fb360-${params.type}`,
      });
    } catch {
      // Non-fatal
    }
  }
}
