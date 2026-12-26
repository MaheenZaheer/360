// ================================================
// Feedback360 Type Definitions
// ================================================

export type BusinessNiche =
  | 'restaurant'
  | 'hotel'
  | 'retail'
  | 'healthcare'
  | 'education'
  | 'other';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportingPreferences {
  frequency: 'daily' | 'weekly' | 'monthly';
  include_pdf: boolean;
  include_negative_alerts: boolean;
}

export interface DashboardModulesConfig {
  kpis: boolean;
  negative_alerts: boolean;
  niche_metrics: boolean;
  trends: boolean;
  sentiment: boolean;
  rating_breakdown: boolean;
  ai_insights: boolean;
  recent_reviews: boolean;
}

export interface Business {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  industry: string | null;
  niche?: BusinessNiche | string | null;
  phone?: string | null;
  address?: string | null;
  logo_url?: string | null;
  contact_email?: string | null;
  reply_to_email?: string | null;
  notification_email?: string | null;
  timezone?: string | null;
  privacy_notice?: string | null;
  reporting_preferences?: ReportingPreferences | null;
  dashboard_modules?: DashboardModulesConfig | null;
  duplicate_window_hours?: number | null;
  active_template_id?: string | null;
  onboarding_completed?: boolean | null;
  review_template?: 'default' | 'warm' | 'dark' | 'vibrant' | 'minimal' | null;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  business_id: string;
  customer_name: string | null;
  customer_email?: string | null;
  rating: number;
  comment: string;
  sentiment: 'positive' | 'neutral' | 'negative' | null;
  source: string;
  category_ratings?: Record<string, number> | null;
  custom_answers?: Record<string, string | number | boolean> | null;
  would_recommend?: boolean | null;
  status?: 'new' | 'replied' | 'resolved';
  owner_reply?: string | null;
  replied_at?: string | null;
  template_id?: string | null;
  collection_id?: string | null;
  detected_issues?: string[] | null;
  ai_summary?: string | null;
  urgency?: 'low' | 'medium' | 'high' | 'critical' | null;
  import_batch_id?: string | null;
  is_demo?: boolean | null;
  created_at: string;
}

export interface AnalysisResult {
  id: string;
  business_id: string;
  analysis_type: 'sentiment' | 'topics' | 'summary' | 'full';
  result: AnalysisData;
  review_count: number;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

export interface AnalysisData {
  sentiment_summary?: {
    positive: number;
    neutral: number;
    negative: number;
    average_rating: number;
  };
  topics?: Array<{
    topic: string;
    count: number;
    sentiment: 'positive' | 'neutral' | 'negative';
  }>;
  categories?: Array<{
    category: string;
    mentions: number;
    sentiment: 'positive' | 'neutral' | 'negative';
    summary?: string;
  }>;
  key_concerns?: string[];
  repeated_problems?: string[];
  strengths?: string[];
  recommendations?: string[];
  urgency_level?: 'low' | 'medium' | 'high' | 'critical';
  summary?: string;
}

export type NotificationType =
  | 'new_review'
  | 'negative_review'
  | 'ai_complaint'
  | 'csv_import'
  | 'system';

export interface AppNotification {
  id: string;
  business_id: string;
  review_id?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
  is_read: boolean;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface CsvImportRecord {
  id: string;
  business_id: string;
  filename: string;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  duplicate_count: number;
  mapping_mode: 'ai' | 'manual' | 'deterministic';
  column_mapping: Record<string, string>;
  created_at: string;
}

export type QuestionType = 'rating' | 'text' | 'textarea' | 'select' | 'boolean';

export interface TemplateQuestion {
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  helperText?: string;
}

export interface ReviewTemplateRecord {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  niche: BusinessNiche | string;
  visual_theme: string;
  rating_categories: string[];
  questions: TemplateQuestion[];
  include_recommend: boolean;
  privacy_notice: string | null;
  is_default: boolean;
  is_system_copy: boolean;
  source_preset_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewCollection {
  id: string;
  business_id: string;
  name: string;
  slug: string;
  description: string | null;
  template_id: string | null;
  template_snapshot: Partial<ReviewTemplateRecord> | null;
  visual_theme: string;
  is_active: boolean;
  submission_count: number;
  created_at: string;
  updated_at: string;
}

export interface ReportHistoryRecord {
  id: string;
  business_id: string;
  report_type: 'pdf_download' | 'csv_export';
  period_label: string;
  period_start: string | null;
  period_end: string | null;
  review_count: number;
  status: 'completed' | 'failed';
  error_message: string | null;
  created_at: string;
}

export interface DashboardStats {
  totalReviews: number;
  averageRating: number;
  positivePercent: number;
  neutralPercent: number;
  negativePercent: number;
  reviewTrends: Array<{
    date: string;
    count: number;
    avgRating: number;
  }>;
  sentimentDistribution: Array<{
    name: string;
    value: number;
    color: string;
  }>;
  recentReviews: Review[];
}

export interface ReportFilters {
  startDate: string;
  endDate: string;
  period: 'daily' | 'weekly' | 'monthly';
  sentiment?: 'positive' | 'neutral' | 'negative' | 'all';
}

export interface ReviewSubmission {
  business_id: string;
  customer_name?: string;
  customer_email: string;
  rating: number;
  comment: string;
}

export type SentimentType = 'positive' | 'neutral' | 'negative';
