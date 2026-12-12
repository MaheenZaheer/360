'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { REVIEW_TEMPLATES, type TemplateId } from '@/lib/templates';
import { getPresetsForNiche, NICHE_LABELS, normalizeNiche } from '@/lib/niche-templates';
import type { ReviewCollection, ReviewTemplateRecord } from '@/lib/types';
import {
  Link2,
  Copy,
  Check,
  Download,
  QrCode,
  ExternalLink,
  Plus,
  Trash2,
  LayoutTemplate,
  Palette,
  Save,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export default function CollectPage() {
  const { business } = useBusiness();
  const [copied, setCopied] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [publicUrl, setPublicUrl] = useState<string>('');

  const initialTemplate: TemplateId = (() => {
    if (business?.review_template && business.review_template in REVIEW_TEMPLATES) {
      return business.review_template as TemplateId;
    }
    return 'default';
  })();

  const [selectedTheme, setSelectedTheme] = useState<TemplateId>(initialTemplate);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeNotice, setThemeNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Collections & Saved Templates
  const [collections, setCollections] = useState<ReviewCollection[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<ReviewTemplateRecord[]>([]);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColTemplateKey, setNewColTemplateKey] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);
  const [colMigrationRequired, setColMigrationRequired] = useState(false);
  const [colQrMap, setColQrMap] = useState<Record<string, string>>({});

  const businessNiche = normalizeNiche(business?.niche || business?.industry);
  const nichePresets = getPresetsForNiche(businessNiche);

  useEffect(() => {
    if (typeof window !== 'undefined' && business?.slug) {
      const url = `${window.location.origin}/r/${business.slug}`;
      setPublicUrl(url);
      QRCode.toDataURL(url, {
        width: 320,
        margin: 2,
        color: { dark: '#1e1b4b', light: '#ffffff' },
      })
        .then(setQrCodeDataUrl)
        .catch(() => undefined);
    }
  }, [business?.slug]);

  const loadCollectionsAndTemplates = useCallback(async () => {
    if (!business?.id) return;
    try {
      const [colRes, tplRes] = await Promise.all([
        fetch(`/api/collections?business_id=${encodeURIComponent(business.id)}`),
        fetch(`/api/templates?business_id=${encodeURIComponent(business.id)}`),
      ]);
      const colJson = await colRes.json();
      const tplJson = await tplRes.json();

      if (colJson.success) {
        setCollections(colJson.collections || []);
        setColMigrationRequired(Boolean(colJson.migrationRequired));

        // Generate QR for each collection
        if (typeof window !== 'undefined' && business.slug) {
          const entries = await Promise.all(
            (colJson.collections || []).map(async (c: ReviewCollection) => {
              const url = `${window.location.origin}/r/${business.slug}?c=${encodeURIComponent(c.slug)}`;
              const dataUrl = await QRCode.toDataURL(url, { width: 180, margin: 1 });
              return [c.id, dataUrl] as const;
            })
          );
          setColQrMap(Object.fromEntries(entries));
        }
      }
      if (tplJson.success) {
        setSavedTemplates(tplJson.templates || []);
      }
    } catch {
      // Non-fatal
    }
  }, [business?.id, business?.slug]);

  useEffect(() => {
    loadCollectionsAndTemplates();
  }, [loadCollectionsAndTemplates]);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore
    }
  };

  const downloadDataUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSaveTheme = async () => {
    if (!business?.id) return;
    setSavingTheme(true);
    setThemeNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('businesses')
        .update({ review_template: selectedTheme, updated_at: new Date().toISOString() })
        .eq('id', business.id);

      if (error) throw error;
      setThemeNotice({ type: 'success', text: 'Default visual style updated.' });
    } catch (err) {
      setThemeNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save theme.',
      });
    } finally {
      setSavingTheme(false);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business?.id || !newColName.trim()) return;
    setCreatingCol(true);
    setThemeNotice(null);

    try {
      let template_id: string | null = null;
      let template_snapshot: Record<string, unknown> | null = null;
      let visual_theme = selectedTheme;

      if (newColTemplateKey.startsWith('saved:')) {
        const id = newColTemplateKey.replace('saved:', '');
        const found = savedTemplates.find((t) => t.id === id);
        if (found) {
          template_id = found.id;
          template_snapshot = found as unknown as Record<string, unknown>;
          visual_theme = (found.visual_theme as TemplateId) || selectedTheme;
        }
      } else if (newColTemplateKey.startsWith('preset:')) {
        const key = newColTemplateKey.replace('preset:', '');
        const preset = nichePresets.find((p) => p.key === key);
        if (preset) {
          visual_theme = preset.recommendedTheme;
          template_snapshot = {
            rating_categories: preset.ratingCategories,
            questions: preset.questions,
            include_recommend: preset.includeRecommend,
            privacy_notice: preset.privacyNotice,
            name: preset.name,
          };
        }
      }

      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          name: newColName.trim(),
          description: newColDesc.trim() || null,
          template_id,
          template_snapshot,
          visual_theme,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not create collection.');
      }

      setNewColName('');
      setNewColDesc('');
      setNewColTemplateKey('');
      setThemeNotice({ type: 'success', text: 'New review collection link & QR code created.' });
      loadCollectionsAndTemplates();
    } catch (err) {
      setThemeNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create collection.',
      });
    } finally {
      setCreatingCol(false);
    }
  };

  const handleDeleteCollection = async (id: string) => {
    if (!business?.id) return;
    await fetch(
      `/api/collections?id=${encodeURIComponent(id)}&business_id=${encodeURIComponent(business.id)}`,
      { method: 'DELETE' }
    );
    loadCollectionsAndTemplates();
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900">
            Review Collection &amp; QR Codes
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Share your primary link, create multiple collection pages with different templates, and download QR codes.
          </p>
        </div>
        <Link href="/templates">
          <Button variant="outline" size="sm" className="gap-1.5">
            <LayoutTemplate className="h-4 w-4" />
            Manage Templates
          </Button>
        </Link>
      </div>

      {themeNotice && (
        <div
          className={`flex items-center gap-2 text-sm rounded-xl border p-3.5 ${
            themeNotice.type === 'success'
              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
              : 'text-red-700 bg-red-50 border-red-200'
          }`}
        >
          {themeNotice.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{themeNotice.text}</span>
        </div>
      )}

      {/* Primary Public Link & QR Code */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-indigo-600" />
              <CardTitle>Primary Review Link</CardTitle>
            </div>
            <CardDescription>
              Uses your active default template for {NICHE_LABELS[businessNiche]}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={publicUrl}
                className="w-full text-xs font-mono bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-gray-700 select-all"
              />
              <Button
                type="button"
                size="sm"
                variant={copied === 'main' ? 'secondary' : 'primary'}
                onClick={() => copyText(publicUrl, 'main')}
                className="shrink-0 gap-1.5"
              >
                {copied === 'main' ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy
                  </>
                )}
              </Button>
            </div>
            {publicUrl && (
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                Preview customer review form
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-indigo-600" />
              <CardTitle>Primary QR Code</CardTitle>
            </div>
            <CardDescription>Print on receipts, tables, checkout counters, or flyers.</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-6">
            <div className="bg-white p-2.5 rounded-xl border border-gray-200 shadow-sm shrink-0">
              {qrCodeDataUrl ? (
                <img src={qrCodeDataUrl} alt="Review QR Code" className="w-28 h-28 object-contain" />
              ) : (
                <div className="w-28 h-28 bg-gray-100 animate-pulse rounded" />
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadDataUrl(qrCodeDataUrl, `${business.slug}-qr-code.png`)}
              disabled={!qrCodeDataUrl}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Download PNG
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Multiple Review Collection Pages */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Multiple Review Collections (Links &amp; QR Codes)</CardTitle>
          <CardDescription>
            Create separate collection pages for different branches, dining areas, or feedback templates and track submissions individually.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {colMigrationRequired && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg">
              Run <code className="font-mono">supabase/migrations/001_product_upgrade.sql</code> in Supabase to enable multiple collection pages.
            </p>
          )}

          <form onSubmit={handleCreateCollection} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end p-4 rounded-xl bg-gray-50 border border-gray-200">
            <Input
              label="Collection Name"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="e.g. Takeaway Counter"
              required
            />
            <Input
              label="Custom Greeting (Optional)"
              value={newColDesc}
              onChange={(e) => setNewColDesc(e.target.value)}
              placeholder="Rate your takeaway order!"
            />
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Template Structure</label>
              <select
                value={newColTemplateKey}
                onChange={(e) => setNewColTemplateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
              >
                <option value="">Default ({NICHE_LABELS[businessNiche]})</option>
                {savedTemplates.length > 0 && (
                  <optgroup label="Your Saved Templates">
                    {savedTemplates.map((t) => (
                      <option key={t.id} value={`saved:${t.id}`}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={`${NICHE_LABELS[businessNiche]} Presets`}>
                  {nichePresets.map((p) => (
                    <option key={p.key} value={`preset:${p.key}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <Button type="submit" loading={creatingCol} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Create Link
            </Button>
          </form>

          {collections.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {collections.map((col) => {
                const colUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/r/${business.slug}?c=${encodeURIComponent(col.slug)}`
                    : '';
                return (
                  <div key={col.id} className="p-4 rounded-xl border border-gray-200 flex gap-4 items-center bg-white">
                    {colQrMap[col.id] && (
                      <img src={colQrMap[col.id]} alt={col.name} className="w-20 h-20 border rounded-lg shrink-0" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-sm text-gray-900 truncate">{col.name}</h4>
                        <Badge variant="info">{col.submission_count || 0} reviews</Badge>
                      </div>
                      <p className="text-[11px] text-gray-500 font-mono truncate">{colUrl}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Button size="sm" variant="outline" onClick={() => copyText(colUrl, col.id)} className="text-xs gap-1">
                          {copied === col.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copied === col.id ? 'Copied' : 'Copy Link'}
                        </Button>
                        {colQrMap[col.id] && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadDataUrl(colQrMap[col.id], `${col.slug}-qr.png`)}
                            className="text-xs gap-1"
                          >
                            <Download className="h-3 w-3" />
                            QR
                          </Button>
                        )}
                        <a href={colUrl} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="ghost" className="text-xs gap-1">
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </Button>
                        </a>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteCollection(col.id)}
                          className="text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Default Visual Style (preserved from previous version) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="h-5 w-5 text-indigo-600" />
              Visual Appearance Theme
            </CardTitle>
            <CardDescription>Optional color theme applied to your primary review form.</CardDescription>
          </div>
          <Button size="sm" onClick={handleSaveTheme} loading={savingTheme} className="gap-1.5">
            <Save className="h-4 w-4" />
            Save Theme
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {(Object.keys(REVIEW_TEMPLATES) as TemplateId[]).map((key) => {
              const t = REVIEW_TEMPLATES[key];
              const isSelected = selectedTheme === key;
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedTheme(key)}
                  className={cn(
                    'p-3 rounded-xl border-2 text-left transition-all cursor-pointer',
                    isSelected ? 'border-indigo-600 bg-indigo-50/30' : 'border-gray-200 hover:border-gray-300'
                  )}
                >
                  <div className="flex gap-1 mb-2">
                    <span className="h-3.5 w-3.5 rounded-full border border-gray-300" style={{ backgroundColor: t.previewColors.bg }} />
                    <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.previewColors.accent }} />
                  </div>
                  <p className="text-xs font-semibold text-gray-900 truncate">{t.name}</p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
