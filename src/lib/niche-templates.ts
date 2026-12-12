// Genuine, niche-specific review template presets with distinct question structures,
// rating categories, and customer feedback experiences (NOT just color changes).

import type { BusinessNiche, TemplateQuestion } from '@/lib/types';

export interface NichePreset {
  key: string;
  name: string;
  niche: BusinessNiche;
  description: string;
  recommendedTheme: 'default' | 'warm' | 'dark' | 'vibrant' | 'minimal';
  ratingCategories: string[];
  questions: TemplateQuestion[];
  includeRecommend: boolean;
  privacyNotice: string;
}

export const NICHE_LABELS: Record<BusinessNiche, string> = {
  restaurant: 'Restaurant & Cafe',
  hotel: 'Hotel & Hospitality',
  retail: 'Retail & Shopping',
  healthcare: 'Healthcare & Clinics',
  education: 'Education & Training',
  other: 'Other Business',
};

export const NICHE_DASHBOARD_CATEGORIES: Record<BusinessNiche, string[]> = {
  restaurant: ['Food Quality', 'Taste', 'Staff Behaviour', 'Service Speed', 'Cleanliness', 'Ambience', 'Value for Money'],
  hotel: ['Room Cleanliness', 'Room Comfort', 'Staff Behaviour', 'Check-in Experience', 'Food Quality', 'Facilities'],
  retail: ['Product Quality', 'Product Variety', 'Pricing', 'Staff Assistance', 'Store Experience', 'Delivery Experience'],
  healthcare: ['Appointment Experience', 'Staff Behaviour', 'Waiting Time', 'Cleanliness', 'Communication'],
  education: ['Teaching Quality', 'Learning Experience', 'Staff Support', 'Course Content', 'Facilities'],
  other: ['Service Quality', 'Communication', 'Staff Behaviour', 'Value for Money', 'Overall Experience'],
};

const DEFAULT_PRIVACY =
  'Your email address is kept strictly private and is only used so the business can respond to your feedback and help resolve any issues.';

export const NICHE_TEMPLATE_PRESETS: NichePreset[] = [
  // ================= RESTAURANT & CAFE =================
  {
    key: 'restaurant-detailed-dining',
    name: 'Detailed Dining Experience',
    niche: 'restaurant',
    description:
      'Comprehensive 8-category dining evaluation covering food quality, taste, presentation, service speed, staff, cleanliness, ambience, and value.',
    recommendedTheme: 'warm',
    ratingCategories: [
      'Food Quality',
      'Taste',
      'Food Presentation',
      'Staff Behaviour',
      'Service Speed',
      'Cleanliness',
      'Ambience',
      'Value for Money',
    ],
    questions: [
      {
        id: 'visit_type',
        label: 'How did you dine with us?',
        type: 'select',
        required: false,
        options: ['Dine-in', 'Takeaway', 'Delivery', 'Catering / Event'],
      },
      {
        id: 'standout_dish',
        label: 'Which dish or drink stood out the most?',
        type: 'text',
        required: false,
        placeholder: 'e.g. Grilled salmon, Iced latte...',
      },
      {
        id: 'improvement_notes',
        label: 'Anything we should improve for your next visit?',
        type: 'textarea',
        required: false,
        placeholder: 'Share thoughts on wait time, seating, seasoning, parking...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },
  {
    key: 'restaurant-quick-review',
    name: 'Quick Customer Review',
    niche: 'restaurant',
    description:
      'Fast, lightweight feedback form designed for QR table tents and receipts — asks overall experience, highlight, and improvement area.',
    recommendedTheme: 'default',
    ratingCategories: ['Overall Experience'],
    questions: [
      {
        id: 'liked_most',
        label: 'What did you like most?',
        type: 'text',
        required: true,
        placeholder: 'e.g. Warm welcome, fresh food, fast checkout...',
      },
      {
        id: 'could_improve',
        label: 'What could we improve?',
        type: 'textarea',
        required: false,
        placeholder: 'Tell us one thing that would make your experience even better.',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },
  {
    key: 'restaurant-food-service',
    name: 'Food and Service Feedback',
    niche: 'restaurant',
    description:
      'Focused operational check covering food quality, staff behaviour, service, waiting time, and actionable guest suggestions.',
    recommendedTheme: 'warm',
    ratingCategories: [
      'Food Quality',
      'Staff Behaviour',
      'Service',
      'Waiting Time',
    ],
    questions: [
      {
        id: 'wait_time_bucket',
        label: 'Approximately how long did you wait for your order?',
        type: 'select',
        required: false,
        options: ['Under 10 minutes', '10–20 minutes', '20–35 minutes', 'Over 35 minutes'],
      },
      {
        id: 'suggestions',
        label: 'Suggestions for our kitchen or service team',
        type: 'textarea',
        required: false,
        placeholder: 'Let us know how we can serve you faster and better.',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },

  // ================= HOTEL & HOSPITALITY =================
  {
    key: 'hotel-full-stay',
    name: 'Complete Hotel Stay Review',
    niche: 'hotel',
    description:
      'Full hospitality survey covering room cleanliness, comfort, staff behaviour, check-in experience, food quality, and facilities.',
    recommendedTheme: 'dark',
    ratingCategories: [
      'Room Cleanliness',
      'Room Comfort',
      'Staff Behaviour',
      'Check-in Experience',
      'Food Quality',
      'Facilities',
      'Overall Stay',
    ],
    questions: [
      {
        id: 'stay_purpose',
        label: 'Purpose of your stay',
        type: 'select',
        required: false,
        options: ['Leisure / Vacation', 'Business Travel', 'Family Event', 'Other'],
      },
      {
        id: 'favorite_amenity',
        label: 'Which amenity or service impressed you most?',
        type: 'text',
        required: false,
        placeholder: 'e.g. Breakfast buffet, pool, front desk team...',
      },
      {
        id: 'room_issue',
        label: 'Did anything in your room need attention?',
        type: 'textarea',
        required: false,
        placeholder: 'Noise, AC/heating, Wi-Fi, housekeeping, parking...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },
  {
    key: 'hotel-express-checkout',
    name: 'Express Check-out Pulse',
    niche: 'hotel',
    description:
      'Short check-out survey focused on check-in smoothness, room cleanliness, and staff warmth.',
    recommendedTheme: 'default',
    ratingCategories: ['Room Cleanliness', 'Check-in Experience', 'Staff Behaviour'],
    questions: [
      {
        id: 'return_stay',
        label: 'Would you book with us again?',
        type: 'boolean',
        required: false,
      },
      {
        id: 'checkout_note',
        label: 'Any notes for our management team?',
        type: 'textarea',
        required: false,
        placeholder: 'Quick thoughts on your stay...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },

  // ================= RETAIL & SHOPPING =================
  {
    key: 'retail-store-product',
    name: 'Retail & Shopping Experience',
    niche: 'retail',
    description:
      'Evaluates product quality, variety, pricing, staff assistance, store experience, and delivery (if applicable).',
    recommendedTheme: 'minimal',
    ratingCategories: [
      'Product Quality',
      'Product Variety',
      'Pricing',
      'Staff Assistance',
      'Store Experience',
      'Delivery Experience',
    ],
    questions: [
      {
        id: 'shopping_channel',
        label: 'How did you shop with us?',
        type: 'select',
        required: false,
        options: ['In-store', 'Online Delivery', 'Click & Collect'],
      },
      {
        id: 'found_everything',
        label: 'Did you find everything you were looking for?',
        type: 'boolean',
        required: false,
      },
      {
        id: 'missing_item',
        label: 'Any product or size you wish we carried?',
        type: 'text',
        required: false,
        placeholder: 'Optional suggestion for our buyers...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },
  {
    key: 'retail-delivery-check',
    name: 'Post-Delivery Product Check',
    niche: 'retail',
    description:
      'Tailored for e-commerce and delivery orders to capture packaging, timeliness, and product quality feedback.',
    recommendedTheme: 'default',
    ratingCategories: ['Product Quality', 'Delivery Experience', 'Pricing'],
    questions: [
      {
        id: 'item_condition',
        label: 'Did your order arrive on time and in great condition?',
        type: 'boolean',
        required: true,
      },
      {
        id: 'product_feedback',
        label: 'How satisfied are you with the product itself?',
        type: 'textarea',
        required: false,
        placeholder: 'Quality, sizing, packaging, instructions...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },

  // ================= HEALTHCARE & CLINICS =================
  {
    key: 'healthcare-patient-visit',
    name: 'Patient Visit Experience',
    niche: 'healthcare',
    description:
      'Privacy-conscious clinic survey focusing on appointment scheduling, staff behaviour, waiting time, cleanliness, and communication.',
    recommendedTheme: 'vibrant',
    ratingCategories: [
      'Appointment Experience',
      'Staff Behaviour',
      'Waiting Time',
      'Cleanliness',
      'Communication',
      'Overall Service Experience',
    ],
    questions: [
      {
        id: 'booking_method',
        label: 'How did you book your appointment?',
        type: 'select',
        required: false,
        options: ['Phone', 'Online Portal', 'Walk-in', 'Referral'],
      },
      {
        id: 'wait_duration',
        label: 'How long did you wait past your scheduled time?',
        type: 'select',
        required: false,
        options: ['Seen on time', 'Under 15 min', '15–30 min', 'Over 30 min'],
      },
      {
        id: 'service_notes',
        label: 'Please share feedback about the clinic service (do not include medical details)',
        type: 'textarea',
        required: false,
        placeholder: 'Front desk courtesy, clarity of instructions, cleanliness...',
      },
    ],
    includeRecommend: true,
    privacyNotice:
      'Privacy notice: Please do NOT include personal medical details, diagnoses, or sensitive health information. Your email is kept strictly private and used only for follow-up on service quality.',
  },

  // ================= EDUCATION & TRAINING =================
  {
    key: 'education-course-eval',
    name: 'Course & Training Evaluation',
    niche: 'education',
    description:
      'Structured evaluation for schools, academies, and bootcamps covering teaching quality, learning experience, staff support, content, and facilities.',
    recommendedTheme: 'default',
    ratingCategories: [
      'Teaching Quality',
      'Learning Experience',
      'Staff Support',
      'Course Content',
      'Facilities',
      'Overall Satisfaction',
    ],
    questions: [
      {
        id: 'format',
        label: 'Learning format',
        type: 'select',
        required: false,
        options: ['In-person', 'Online Live', 'Self-paced', 'Hybrid'],
      },
      {
        id: 'most_valuable',
        label: 'What was the most valuable part of this course or program?',
        type: 'text',
        required: false,
        placeholder: 'e.g. Hands-on projects, instructor clarity...',
      },
      {
        id: 'curriculum_feedback',
        label: 'What topics or resources would you add or improve?',
        type: 'textarea',
        required: false,
        placeholder: 'Share suggestions on pace, materials, support...',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },

  // ================= OTHER BUSINESS =================
  {
    key: 'other-flexible-starter',
    name: 'General Service Feedback',
    niche: 'other',
    description:
      'Flexible template for agencies, salons, repair shops, consultants, and any service business.',
    recommendedTheme: 'default',
    ratingCategories: [
      'Service Quality',
      'Communication',
      'Staff Behaviour',
      'Value for Money',
    ],
    questions: [
      {
        id: 'best_part',
        label: 'What stood out positively?',
        type: 'text',
        required: false,
        placeholder: 'Tell us what we did well...',
      },
      {
        id: 'improvement_idea',
        label: 'How can we improve?',
        type: 'textarea',
        required: false,
        placeholder: 'Any suggestion is welcome.',
      },
    ],
    includeRecommend: true,
    privacyNotice: DEFAULT_PRIVACY,
  },
];

export function getPresetsForNiche(niche?: string | null): NichePreset[] {
  const normalized = (niche || 'other').toLowerCase() as BusinessNiche;
  const matching = NICHE_TEMPLATE_PRESETS.filter((p) => p.niche === normalized);
  return matching.length > 0 ? matching : NICHE_TEMPLATE_PRESETS.filter((p) => p.niche === 'other');
}

export function getDefaultPresetForNiche(niche?: string | null): NichePreset {
  const presets = getPresetsForNiche(niche);
  return presets[0] || NICHE_TEMPLATE_PRESETS[NICHE_TEMPLATE_PRESETS.length - 1];
}

export function normalizeNiche(input?: string | null): BusinessNiche {
  const s = (input || '').toLowerCase();
  if (s.includes('restaur') || s.includes('cafe') || s.includes('food') || s.includes('dining') || s.includes('bakery')) {
    return 'restaurant';
  }
  if (s.includes('hotel') || s.includes('hospit') || s.includes('resort') || s.includes('stay') || s.includes('motel')) {
    return 'hotel';
  }
  if (s.includes('retail') || s.includes('shop') || s.includes('store') || s.includes('ecom') || s.includes('commerce')) {
    return 'retail';
  }
  if (s.includes('health') || s.includes('clinic') || s.includes('med') || s.includes('dental') || s.includes('hospital')) {
    return 'healthcare';
  }
  if (s.includes('edu') || s.includes('school') || s.includes('train') || s.includes('course') || s.includes('academy')) {
    return 'education';
  }
  return 'other';
}
