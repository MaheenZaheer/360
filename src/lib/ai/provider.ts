// Server-side AI provider for review analysis
// Supports OpenAI, Anthropic, and Google AI

import dns from 'node:dns';
import type { Review, AnalysisData } from '@/lib/types';

// Prevent Windows/Node undici IPv6 DNS resolution stalls on external AI APIs
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore in non-Node runtimes
}

interface AIProviderConfig {
  provider: string;
  apiKey: string;
  model: string;
}

function getConfig(): AIProviderConfig | null {
  const provider = process.env.AI_PROVIDER;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;

  if (!provider || !apiKey) return null;

  return {
    provider,
    apiKey,
    model: model || getDefaultModel(provider),
  };
}

function getDefaultModel(provider: string): string {
  const p = provider.toLowerCase();
  switch (p) {
    case 'openai': return 'gpt-4o-mini';
    case 'anthropic': return 'claude-3-haiku-20240307';
    case 'google':
    case 'gemini': return 'gemini-2.5-flash';
    default: return 'gpt-4o-mini';
  }
}

async function callAI(prompt: string, config: AIProviderConfig): Promise<string> {
  const p = config.provider.toLowerCase();
  switch (p) {
    case 'openai':
      return callOpenAI(prompt, config);
    case 'anthropic':
      return callAnthropic(prompt, config);
    case 'google':
    case 'gemini':
      return callGoogle(prompt, config);
    default:
      throw new Error(`Unsupported AI provider: ${config.provider}`);
  }
}

async function callOpenAI(prompt: string, config: AIProviderConfig): Promise<string> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: 'You are a customer review analyst. Always respond with valid JSON.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenAI API error: ${response.status} - ${error}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

async function callAnthropic(prompt: string, config: AIProviderConfig): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: config.model,
      max_tokens: 2048,
      messages: [
        { role: 'user', content: `You are a customer review analyst. Always respond with valid JSON only, no markdown formatting.\n\n${prompt}` },
      ],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Anthropic API error: ${response.status} - ${error}`);
  }

  const data = await response.json();
  return data.content[0].text;
}

async function fetchGoogleModel(prompt: string, apiKey: string, model: string): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        contents: [
          { parts: [{ text: `You are a helpful business review analyst. Always respond with valid JSON only, no markdown formatting.\n\n${prompt}` }] },
        ],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Google AI API error (${model}): ${response.status} - ${error}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text || '')
    .join('');

  if (!text) {
    throw new Error(`Google AI (${model}) returned an empty response.`);
  }
  return text;
}

const GOOGLE_FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-pro',
];

async function callGoogle(prompt: string, config: AIProviderConfig): Promise<string> {
  const candidates = Array.from(
    new Set([config.model, ...GOOGLE_FALLBACK_MODELS].filter(Boolean))
  );

  let lastError: unknown = null;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    try {
      return await fetchGoogleModel(prompt, config.apiKey, model);
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      const isRetryable =
        message.includes(': 404') ||
        message.includes(': 429') ||
        message.includes(': 500') ||
        message.includes(': 503') ||
        message.toLowerCase().includes('timeout') ||
        message.toLowerCase().includes('aborted') ||
        message.toLowerCase().includes('empty response');

      if (!isRetryable || i === candidates.length - 1) {
        throw err;
      }

      console.warn(`Google model "${model}" failed, trying next fallback:`, message);
      // Small backoff on 429/503 before trying next model
      if (message.includes(': 429') || message.includes(': 503')) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Google AI request failed.');
}

function buildAnalysisPrompt(reviews: Review[], nicheContext?: string): string {
  const reviewTexts = reviews.map((r, i) => {
    const cats = r.category_ratings
      ? ` [Categories: ${Object.entries(r.category_ratings).map(([k, v]) => `${k}=${v}/5`).join(', ')}]`
      : '';
    return `Review ${i + 1} (Rating: ${r.rating}/5)${cats}: "${r.comment}"`;
  }).join('\n');

  const nicheLine = nicheContext
    ? `Business industry/niche: "${nicheContext}". Classify complaints and topics using categories relevant to this industry.\n`
    : '';

  return `Analyze these ${reviews.length} customer reviews and provide a comprehensive analysis.
${nicheLine}Important: Do NOT classify an overall positive review (4-5 stars) as negative just because it mentions one minor issue. Separate actual customer facts from your recommendations.

${reviewTexts}

Respond with a JSON object in this exact format:
{
  "sentiment_summary": {
    "positive": <number of positive reviews>,
    "neutral": <number of neutral reviews>,
    "negative": <number of negative reviews>,
    "average_rating": <average rating as decimal>
  },
  "topics": [
    { "topic": "<topic name>", "count": <mention count>, "sentiment": "positive|neutral|negative" }
  ],
  "key_concerns": ["<concern 1>", "<concern 2>"],
  "repeated_problems": ["<recurring issue 1>", "<recurring issue 2>"],
  "strengths": ["<strength 1>", "<strength 2>"],
  "recommendations": ["<recommendation 1>", "<recommendation 2>"],
  "urgency_level": "low|medium|high|critical",
  "summary": "<2-3 sentence summary of overall customer sentiment and key findings>"
}`;
}

function buildSentimentPrompt(review: Review): string {
  return `Classify the overall sentiment of this customer review as exactly one of: "positive", "neutral", or "negative".
Important: Do NOT classify an overall positive review as negative merely because it mentions one minor flaw.

Rating: ${review.rating}/5
Review: "${review.comment}"

Respond with a JSON object: { "sentiment": "positive|neutral|negative" }`;
}

export async function analyzeReviews(reviews: Review[], nicheContext?: string): Promise<{
  success: boolean;
  data?: AnalysisData;
  error?: string;
  configured: boolean;
}> {
  const config = getConfig();

  if (!config) {
    return {
      success: false,
      configured: false,
      error: 'AI analysis is not configured. Set AI_PROVIDER and AI_API_KEY in environment variables.',
    };
  }

  if (reviews.length === 0) {
    return {
      success: false,
      configured: true,
      error: 'No reviews to analyze.',
    };
  }

  try {
    const prompt = buildAnalysisPrompt(reviews, nicheContext);
    const rawResponse = await callAI(prompt, config);

    // Parse the JSON response, handling potential markdown code block wrapping
    let jsonString = rawResponse.trim();
    const start = jsonString.indexOf('{');
    const end = jsonString.lastIndexOf('}');
    if (start !== -1 && end > start) {
      jsonString = jsonString.slice(start, end + 1);
    }

    const data: AnalysisData = JSON.parse(jsonString);
    return { success: true, data, configured: true };
  } catch (error) {
    console.error('AI analysis error:', error);
    return {
      success: false,
      configured: true,
      error: error instanceof Error ? error.message : 'Unknown AI analysis error',
    };
  }
}

export async function classifySentiment(review: Review): Promise<{
  sentiment: 'positive' | 'neutral' | 'negative' | null;
  configured: boolean;
}> {
  const config = getConfig();

  if (!config) {
    // Fallback: simple rule-based classification
    return { sentiment: ruleBasedSentiment(review), configured: false };
  }

  try {
    const prompt = buildSentimentPrompt(review);
    const rawResponse = await callAI(prompt, config);

    let jsonString = rawResponse.trim();
    if (jsonString.startsWith('```')) {
      jsonString = jsonString.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }

    const data = JSON.parse(jsonString);
    return { sentiment: data.sentiment, configured: true };
  } catch {
    // Fallback to rule-based
    return { sentiment: ruleBasedSentiment(review), configured: false };
  }
}

function ruleBasedSentiment(review: Review): 'positive' | 'neutral' | 'negative' {
  if (review.rating >= 4) return 'positive';
  if (review.rating === 3) return 'neutral';
  return 'negative';
}

export function isAIConfigured(): boolean {
  return getConfig() !== null;
}


// ================================================
// Owner reply suggestions
// The AI first lists the specific points of the review, then writes a
// reply that must address each point. This keeps replies specific.
// ================================================

export async function suggestReply(
  review: Review,
  businessName: string
): Promise<{ success: boolean; reply?: string; error?: string; configured: boolean }> {
  const config = getConfig();
  if (!config) {
    return { success: false, configured: false, error: 'AI is not configured.' };
  }

  const categories = review.category_ratings
    ? Object.entries(review.category_ratings)
        .map(([name, value]) => `${name}: ${value}/5`)
        .join(', ')
    : 'not provided';

  const prompt = `You are the owner of "${businessName}". A customer left the review below. Write a reply to them.

Step 1: List every specific problem or compliment the customer mentioned, using concrete words from the review (for example "waited 45 minutes", "table was dirty", "waiter was rude").
Step 2: Write the reply. The reply MUST refer to EACH point from Step 1 by name.

Rules for the reply:
- 3 to 4 sentences, polite, warm and professional, in the first person ("I" or "we").
- If the rating is 3 or lower: apologise for the specific problems, then say one concrete thing you will do (for example, speak with the team about it today).
- If the rating is 4 or 5: thank them for the specific things they liked and invite them back.
- Never write generic lines such as "thank you for your feedback", "we apologise for any inconvenience" or "we will take your comments into consideration" without naming the actual problem.
- Do not promise refunds, discounts or compensation. Do not invent facts.
- Write the reply in the same language as the review.

Customer name: ${review.customer_name || 'not given'}
Rating: ${review.rating}/5
Category ratings: ${categories}
Review: "${review.comment}"

Respond with JSON only, in exactly this format:
{
  "specific_points": ["<point 1>", "<point 2>"],
  "reply": "<the reply text>"
}`;

  try {
    const raw = await callAI(prompt, config);

    let jsonString = raw.trim();
    const start = jsonString.indexOf('{');
    const end = jsonString.lastIndexOf('}');
    if (start !== -1 && end > start) {
      jsonString = jsonString.slice(start, end + 1);
    }

    const parsed = JSON.parse(jsonString);
    const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';

    if (!reply) {
      return { success: false, configured: true, error: 'The AI returned an empty reply.' };
    }
    return { success: true, reply, configured: true };
  } catch (error) {
    console.error('AI reply error:', error);
    return {
      success: false,
      configured: true,
      error: error instanceof Error ? error.message : 'Unknown AI error',
    };
  }
}