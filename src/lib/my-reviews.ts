// Remembers (in the customer's own browser) the private tokens of reviews they
// submitted, so they can see the owner's reply when they come back.

const KEY = 'feedback360:my-reviews';
const MAX_STORED = 30;

export interface StoredReview {
  token: string;
  businessId: string;
  createdAt: string;
}

export function getStoredReviews(): StoredReview[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r.token === 'string' && typeof r.businessId === 'string')
      : [];
  } catch {
    return [];
  }
}

export function storeReview(entry: StoredReview) {
  if (typeof window === 'undefined') return;
  try {
    const next = [entry, ...getStoredReviews().filter((r) => r.token !== entry.token)].slice(
      0,
      MAX_STORED
    );
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage can be blocked (private mode) — the tracking link still works.
  }
}