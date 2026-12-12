# Feedback360 — AI-Powered Customer Review Management System

Feedback360 is a multi-business customer feedback and review management platform that helps businesses collect customer reviews, analyse feedback using AI, identify problems, respond to customers, and improve their services through data-driven insights.

Businesses can create customised review collection pages, collect feedback through QR codes, monitor customer satisfaction, generate detailed reports, and communicate with customers through email.

---

## Key Features

### 1. Business Management & Authentication
- Secure user registration and login.
- Supabase authentication.
- Business-specific onboarding.
- Business profile management.
- Multi-business support.
- Protected dashboard and role-based access.
- Business-specific data isolation using Row Level Security (RLS).

### 2. Customer Review Collection
- Generate unique public review links.
- Generate QR codes for review collection.
- Create multiple review collection pages.
- Collect customer names and email addresses.
- Customised customer review forms.
- Star ratings and written feedback.
- Mobile-friendly review submission pages.
- Business-specific review collections.

### 3. AI-Powered Review Analysis
Analyse customer feedback using integrated AI providers.

Supported providers include:
- OpenAI
- Anthropic
- Google Gemini
- Local NLP fallback

Analysis capabilities include:
- Sentiment classification.
- Positive, negative and neutral feedback identification.
- Customer satisfaction analysis.
- Common complaint detection.
- Frequently appreciated features.
- Category-based feedback analysis.
- Repeated problem identification.
- Urgency detection.
- AI-generated business improvement suggestions.

### 4. Review Management & Owner Responses
- View and manage customer reviews.
- Identify negative reviews.
- Highlight unresolved complaints.
- Filter reviews by sentiment and status.
- Generate AI-assisted reply suggestions.
- Write customised owner responses.
- Mark reviews as resolved.
- Track customer response email delivery.
- Retry failed email deliveries.

### 5. Business-Specific Review Templates

Feedback360 provides structured review templates for different business industries.

Available categories include:

| Business Type | Review Categories |
|---|---|
| Restaurants & Cafes | Food quality, taste, service, ambience, cleanliness |
| Hotels & Hospitality | Room cleanliness, comfort, staff behaviour, facilities |
| Retail & Shopping | Product quality, pricing, staff assistance, shopping experience |
| Healthcare & Clinics | Appointment experience, waiting time, cleanliness, communication |
| Education & Training | Teaching quality, course content, learning experience |
| Other Businesses | General service feedback |

Template functionality:
- Select predefined templates.
- Preview customer-facing forms.
- Add and remove questions.
- Customise rating categories.
- Reorder questions.
- Set required fields.
- Create custom templates.
- Duplicate existing templates.
- Manage multiple review collections.

Templates differ in their question structures and feedback categories, not only their visual themes.

### 6. Business-Specific Dashboard

The dashboard provides an overview of business performance.

Dashboard metrics include:
- Total reviews.
- Average customer rating.
- Positive reviews.
- Negative reviews.
- Neutral reviews.
- Unresolved complaints.
- Pending owner replies.
- Email delivery failures.
- Repeated customer complaints.
- Category-wise ratings.

Dashboard modules adapt to the selected business niche.

### 7. Advanced Reporting

Generate reports based on actual customer review data.

**PDF Reports**

Download professional evaluation reports containing:
- Business information.
- Reporting period.
- Review statistics.
- Average ratings.
- Sentiment distribution.
- AI-generated executive summary.
- Category-wise ratings.
- Common complaints.
- Customer satisfaction insights.
- Strengths and weaknesses.
- Unresolved complaints.
- Improvement recommendations.

**CSV Export**

Export customer review data with relevant fields, including:
- Review ID.
- Business name.
- Customer information.
- Review date.
- Ratings.
- Review text.
- Sentiment.
- Detected issues.
- AI summary.
- Owner response.
- Resolution status.
- Email delivery status.

Reporting periods:
- Last 7 days.
- Last 30 days.
- Last 3 months.
- Custom date range.

### 8. Email Automation

Powered by Resend.

Email functionality includes:
- Automatic customer emails containing owner replies.
- Custom business messages.
- PDF report delivery.
- Test emails.
- Email delivery history.
- Failed email tracking.
- Email retry functionality.
- Business reply-to settings.
- Verified sender identity.
- Resend webhook integration.

**Important:** Sending emails requires a verified sender identity and valid Resend configuration. Business contact and reply-to addresses are managed separately from the verified sending identity.

### 9. Custom Email Campaigns & Scheduled Reports

Business owners can:
- Send customised emails to specific recipients.
- Add custom subjects and messages.
- Send PDF reports through email.
- Schedule daily reports.
- Schedule weekly reports.
- Schedule monthly reports.
- Select reporting time zones.
- Manage scheduled deliveries.
- Monitor email delivery history.

Scheduled report execution uses a protected server-side cron endpoint.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| Next.js | Full-stack application framework |
| TypeScript | Application development |
| Tailwind CSS | User interface styling |
| Supabase | Database and authentication |
| PostgreSQL | Relational database |
| Supabase RLS | Data access security |
| OpenAI | AI-powered review analysis |
| Anthropic | AI-powered review analysis |
| Google Gemini | AI-powered review analysis |
| Local NLP | Fallback text analysis |
| Resend | Email delivery |
| jsPDF | PDF report generation |
| jspdf-autotable | PDF tables |
| Vercel | Application deployment |

---

## Project Structure

```text
feedback360/
│
├── public/
│
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (dashboard)/
│   │   │   ├── dashboard/
│   │   │   ├── reviews/
│   │   │   ├── collect/
│   │   │   ├── analysis/
│   │   │   ├── reports/
│   │   │   ├── templates/
│   │   │   ├── campaigns/
│   │   │   ├── email-settings/
│   │   │   ├── onboarding/
│   │   │   └── settings/
│   │   │
│   │   ├── api/
│   │   │   ├── analyze/
│   │   │   ├── reviews/
│   │   │   ├── email/
│   │   │   ├── templates/
│   │   │   ├── collections/
│   │   │   ├── reports/
│   │   │   ├── business/
│   │   │   ├── cron/
│   │   │   └── webhooks/
│   │   │
│   │   └── r/
│   │
│   ├── components/
│   │   ├── business/
│   │   ├── dashboard/
│   │   ├── layout/
│   │   ├── reviews/
│   │   └── templates/
│   │
│   └── lib/
│       ├── ai/
│       ├── email/
│       ├── reports/
│       ├── supabase/
│       ├── analytics.ts
│       ├── niche-templates.ts
│       └── types.ts
│
├── supabase/
│   └── migrations/
│
├── .env.example
├── .gitignore
├── package.json
├── next.config.ts
├── tsconfig.json
└── vercel.json
```

---

## Getting Started

### Prerequisites

Install the following:

- Node.js (LTS recommended).
- npm.
- Git.
- Supabase account.
- Resend account for email functionality.
- AI provider API key for AI-powered analysis.

### 1. Clone the Repository

```bash
git clone https://github.com/MaheenZaheer/360.git
```

Navigate to the project directory:

```bash
cd 360
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env.local` file in the project root.

Add the following configuration:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# AI Providers
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_GEMINI_API_KEY=

# Resend Email Configuration
RESEND_API_KEY=
RESEND_FROM_EMAIL=

# Resend Webhook
RESEND_WEBHOOK_SECRET=

# Scheduled Reports
CRON_SECRET=
```

Use the exact environment variable names required by the existing application and `.env.example`.

Do not commit `.env.local` or expose secret API keys in frontend code.

### 4. Configure Supabase

1. Create a Supabase project.
2. Copy the project URL and API keys.
3. Add them to `.env.local`.
4. Open the Supabase SQL Editor.
5. Apply the existing database migrations in the correct order.

For the product upgrade, run:

```text
supabase/migrations/001_product_upgrade.sql
```

This migration adds the database structures required for the new functionality.

Do not reset the existing database.

### 5. Configure Resend

1. Create a Resend account.
2. Add a domain you own.
3. Configure the DNS records provided by Resend.
4. Verify your sending domain.
5. Generate an API key.
6. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.
7. Configure the webhook endpoint if delivery event tracking is required.

Webhook endpoint:

```text
/api/webhooks/resend
```

### 6. Run the Development Server

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

---

## Production Deployment

Feedback360 can be deployed using Vercel.

### Deployment Steps

1. Push the project to GitHub.
2. Import the repository into Vercel.
3. Configure the required environment variables.
4. Confirm that the Supabase migrations have been applied.
5. Configure the verified Resend sender domain.
6. Configure the Resend webhook.
7. Configure `CRON_SECRET`.
8. Deploy the application.

The project includes a `vercel.json` configuration for scheduled report execution.

The scheduled endpoint is:

```text
/api/cron/reports
```

It requires secure cron authentication.

---

## Security

Feedback360 uses several security mechanisms:

- Supabase authentication.
- Row Level Security (RLS).
- Business-specific data access.
- Server-side API validation.
- Protected dashboard routes.
- Server-side API keys.
- Secure email delivery configuration.
- Protected scheduled tasks.
- Customer email privacy.
- Business ownership verification.

Never expose service role keys or third-party API secrets in client-side code.

---

## Future Development

Potential future improvements include:

- Advanced customer retention analytics.
- Review trend forecasting.
- Automated complaint prioritisation.
- Multi-language customer review forms.
- More industry-specific templates.
- Advanced business comparison reports.
- Additional communication integrations.
- Customer feedback trend predictions.

---

## Project Information

**Project Name:** Feedback360

**Category:** AI-Powered SaaS / Customer Review Management

**Repository:** https://github.com/MaheenZaheer/360

**Deployment:** Vercel

**Database:** Supabase PostgreSQL

**Email Provider:** Resend

**Purpose:** Help businesses understand customer feedback, identify service issues, improve customer satisfaction, and make better business decisions through AI-powered review analysis.

---

## License

Add an appropriate license before distributing or allowing external reuse of this project.
