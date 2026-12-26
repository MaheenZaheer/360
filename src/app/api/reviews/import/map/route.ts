import dns from 'node:dns';
import { NextResponse, type NextRequest } from 'next/server';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore in non-Node runtimes
}
import { createClient } from '@/lib/supabase/server';
import { isAIConfigured } from '@/lib/ai/provider';
import {
  CSV_TARGET_FIELD_OPTIONS,
  suggestDeterministicMapping,
  type CsvTargetField,
} from '@/lib/csv-import';

const ALLOWED_FIELDS = new Set<string>(CSV_TARGET_FIELD_OPTIONS.map((o) => o.value));

async function callAIForColumnMapping(
  headers: string[],
  sampleRows: string[][]
): Promise<Record<string, CsvTargetField> | null> {
  const provider = process.env.AI_PROVIDER?.toLowerCase();
  const apiKey = process.env.AI_API_KEY;
  const model =
    process.env.AI_MODEL ||
    (provider === 'openai'
      ? 'gpt-4o-mini'
      : provider === 'anthropic'
      ? 'claude-3-haiku-20240307'
      : 'gemini-2.5-flash');

  if (!provider || !apiKey) return null;

  // Privacy-conscious tiny sample: mask email local parts before sending headers + 3 sample rows
  const safeSample = sampleRows.slice(0, 3).map((row) =>
    row.map((cell) => {
      const s = String(cell || '').slice(0, 80);
      if (s.includes('@')) {
        const [, domain] = s.split('@');
        return `***@${domain || 'example.com'}`;
      }
      return s;
    })
  );

  const prompt = `Map these CSV headers and sample values to Feedback360 review schema fields.
Allowed target field values ONLY:
${Array.from(ALLOWED_FIELDS).join(', ')}

CSV Headers: ${JSON.stringify(headers)}
Sample Rows (up to 3): ${JSON.stringify(safeSample)}

Return strictly a JSON object mapping each exact CSV header string to one allowed target field string.
Example: {"Customer Review": "review_text", "Stars": "overall_rating", "Unrelated Col": "skip"}`;

  let raw = '';
  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'Return valid JSON only.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    raw = json.choices?.[0]?.message?.content || '';
  } else if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 800,
        messages: [{ role: 'user', content: `Return JSON only.\n\n${prompt}` }],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    raw = json.content?.[0]?.text || '';
  } else {
    const tryGoogle = async (m: string) =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: `Return JSON only.\n\n${prompt}` }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
          }),
        }
      );
    const candidates = Array.from(
      new Set([model, 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'])
    );
    let res: Response | null = null;
    for (const candidate of candidates) {
      try {
        const attempt = await tryGoogle(candidate);
        if (attempt.ok) {
          res = attempt;
          break;
        }
      } catch {
        // Try next fallback model
      }
    }
    if (!res || !res.ok) return null;
    const json = await res.json();
    raw =
      json.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || '')
        .join('') || '';
  }

  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, string>;
  const result: Record<string, CsvTargetField> = {};
  for (const h of headers) {
    const candidate = parsed[h];
    result[h] =
      candidate && ALLOWED_FIELDS.has(candidate) ? (candidate as CsvTargetField) : 'skip';
  }
  return result;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const headers: string[] = Array.isArray(body?.headers)
      ? body.headers.map((h: unknown) => String(h || '').slice(0, 100))
      : [];
    const sampleRows: string[][] = Array.isArray(body?.sampleRows)
      ? body.sampleRows.slice(0, 3)
      : [];
    const useAI = body?.useAI !== false;

    if (headers.length === 0) {
      return NextResponse.json({ error: 'No CSV headers provided.' }, { status: 400 });
    }

    const deterministic = suggestDeterministicMapping(headers, sampleRows);
    const aiConfigured = isAIConfigured();

    if (!useAI || !aiConfigured) {
      return NextResponse.json({
        success: true,
        mode: 'deterministic',
        aiConfigured,
        mapping: deterministic,
        message: !useAI
          ? 'Mapped columns using local deterministic rules (external AI skipped).'
          : 'AI provider is not configured; mapped columns using deterministic pattern matching.',
      });
    }

    try {
      const aiMapping = await callAIForColumnMapping(headers, sampleRows);
      if (aiMapping) {
        // Fill any missed essential columns from deterministic fallback
        const merged: Record<string, CsvTargetField> = { ...aiMapping };
        for (const h of headers) {
          if (merged[h] === 'skip' && deterministic[h] !== 'skip') {
            merged[h] = deterministic[h];
          }
        }
        return NextResponse.json({
          success: true,
          mode: 'ai',
          aiConfigured: true,
          provider: process.env.AI_PROVIDER || 'ai',
          mapping: merged,
          message: `Column mapping suggested by ${process.env.AI_PROVIDER || 'AI'} using headers and 3 masked sample rows.`,
        });
      }
    } catch (err) {
      console.warn('AI CSV mapping failed, using deterministic fallback:', err);
    }

    return NextResponse.json({
      success: true,
      mode: 'deterministic',
      aiConfigured: true,
      mapping: deterministic,
      message: 'AI mapping unavailable right now — applied deterministic fallback mapping.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Column mapping failed.' },
      { status: 500 }
    );
  }
}
