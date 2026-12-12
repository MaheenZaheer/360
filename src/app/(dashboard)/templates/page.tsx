'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useBusiness } from '@/lib/hooks/use-business';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TemplateBuilder, type TemplateDraft } from '@/components/templates/template-builder';
import {
  NICHE_LABELS,
  NICHE_TEMPLATE_PRESETS,
  normalizeNiche,
  type NichePreset,
} from '@/lib/niche-templates';
import type { BusinessNiche, ReviewTemplateRecord } from '@/lib/types';
import {
  LayoutTemplate,
  Plus,
  Copy,
  CheckCircle2,
  Edit3,
  Trash2,
  AlertTriangle,
  Star,
} from 'lucide-react';

export default function TemplatesPage() {
  const { business } = useBusiness();
  const businessNiche = normalizeNiche(business?.niche || business?.industry);

  const [selectedNiche, setSelectedNiche] = useState<BusinessNiche | 'all'>(businessNiche);
  const [customTemplates, setCustomTemplates] = useState<ReviewTemplateRecord[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [builderDraft, setBuilderDraft] = useState<TemplateDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadTemplates = useCallback(async () => {
    if (!business?.id) return;
    try {
      const res = await fetch(`/api/templates?business_id=${encodeURIComponent(business.id)}`);
      const json = await res.json();
      if (json.success) {
        setCustomTemplates(json.templates || []);
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch (err) {
      console.error('Failed to load templates:', err);
    }
  }, [business?.id]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const startFromPreset = (preset: NichePreset, setAsDefault = false) => {
    setBuilderDraft({
      name: preset.name,
      description: preset.description,
      niche: preset.niche,
      visual_theme: preset.recommendedTheme,
      rating_categories: [...preset.ratingCategories],
      questions: preset.questions.map((q) => ({ ...q })),
      include_recommend: preset.includeRecommend,
      privacy_notice: preset.privacyNotice,
      is_default: setAsDefault,
      source_preset_key: preset.key,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startBlank = () => {
    setBuilderDraft({
      name: 'Custom Feedback Form',
      description: 'Collect structured customer feedback tailored to your business.',
      niche: businessNiche,
      visual_theme: 'default',
      rating_categories: ['Overall Service', 'Staff Behaviour', 'Value for Money'],
      questions: [
        {
          id: `q_${Date.now()}`,
          label: 'What did you appreciate most?',
          type: 'text',
          required: false,
          placeholder: 'Share a highlight...',
        },
      ],
      include_recommend: true,
      privacy_notice:
        'Your email address is kept strictly private and used only to respond to your feedback.',
      is_default: false,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const editTemplate = (tpl: ReviewTemplateRecord) => {
    setBuilderDraft({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description || '',
      niche: normalizeNiche(tpl.niche),
      visual_theme: (tpl.visual_theme as TemplateDraft['visual_theme']) || 'default',
      rating_categories: Array.isArray(tpl.rating_categories) ? [...tpl.rating_categories] : [],
      questions: Array.isArray(tpl.questions) ? tpl.questions.map((q) => ({ ...q })) : [],
      include_recommend: tpl.include_recommend !== false,
      privacy_notice: tpl.privacy_notice || '',
      is_default: tpl.is_default,
      source_preset_key: tpl.source_preset_key,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const duplicateTemplate = (tpl: ReviewTemplateRecord) => {
    setBuilderDraft({
      name: `${tpl.name} (Copy)`,
      description: tpl.description || '',
      niche: normalizeNiche(tpl.niche),
      visual_theme: (tpl.visual_theme as TemplateDraft['visual_theme']) || 'default',
      rating_categories: Array.isArray(tpl.rating_categories) ? [...tpl.rating_categories] : [],
      questions: Array.isArray(tpl.questions) ? tpl.questions.map((q) => ({ ...q, id: `${q.id}_${Date.now()}` })) : [],
      include_recommend: tpl.include_recommend !== false,
      privacy_notice: tpl.privacy_notice || '',
      is_default: false,
      source_preset_key: tpl.source_preset_key,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveDraft = async (draft: TemplateDraft) => {
    if (!business?.id) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/templates', {
        method: draft.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, business_id: business.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not save template.');
      }
      setNotice({ type: 'success', text: `Template "${draft.name}" saved successfully.` });
      setBuilderDraft(null);
      loadTemplates();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save template.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (tpl: ReviewTemplateRecord) => {
    if (!business?.id) return;
    const res = await fetch('/api/templates', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: tpl.id, business_id: business.id, is_default: true }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      setNotice({ type: 'success', text: `"${tpl.name}" is now your active default template.` });
      loadTemplates();
    } else {
      setNotice({ type: 'error', text: json.error || 'Could not update default template.' });
    }
  };

  const handleDelete = async (tpl: ReviewTemplateRecord) => {
    if (!business?.id) return;
    const res = await fetch(
      `/api/templates?id=${encodeURIComponent(tpl.id)}&business_id=${encodeURIComponent(business.id)}`,
      { method: 'DELETE' }
    );
    const json = await res.json();
    if (res.ok && json.success) {
      setNotice({ type: 'success', text: `Template "${tpl.name}" deleted.` });
      loadTemplates();
    } else {
      setNotice({ type: 'error', text: json.error || 'Could not delete template.' });
    }
  };

  const visiblePresets =
    selectedNiche === 'all'
      ? NICHE_TEMPLATE_PRESETS
      : NICHE_TEMPLATE_PRESETS.filter((p) => p.niche === selectedNiche);

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2">
            <LayoutTemplate className="h-6 w-6 text-indigo-600" />
            Review Templates &amp; Builder
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Industry-specific question structures and rating categories — not just color themes. Every template requires a private customer email.
          </p>
        </div>
        <Button onClick={startBlank} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          New Custom Template
        </Button>
      </div>

      {migrationRequired && (
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Database migration required for saving custom templates</p>
            <p className="text-xs mt-1 text-amber-800">
              Run <code className="px-1 py-0.5 bg-amber-100 rounded font-mono">supabase/migrations/001_product_upgrade.sql</code> in Supabase SQL Editor. Preset templates can still be previewed and customized below.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {builderDraft && (
        <TemplateBuilder
          initial={builderDraft}
          saving={saving}
          onSave={handleSaveDraft}
          onCancel={() => setBuilderDraft(null)}
        />
      )}

      {/* Saved Custom Templates */}
      {customTemplates.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-gray-900">Your Saved Templates ({customTemplates.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {customTemplates.map((tpl) => (
              <Card key={tpl.id} className={tpl.is_default ? 'border-indigo-500 ring-1 ring-indigo-500/20' : ''}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="info" className="text-[11px]">
                      {NICHE_LABELS[normalizeNiche(tpl.niche)]}
                    </Badge>
                    {tpl.is_default && <Badge variant="success">Active Default</Badge>}
                  </div>
                  <CardTitle className="text-base mt-2">{tpl.name}</CardTitle>
                  <CardDescription className="text-xs line-clamp-2">{tpl.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-xs text-gray-600 space-y-1">
                    <p><strong>{tpl.rating_categories?.length || 0}</strong> rating categories</p>
                    <p><strong>{tpl.questions?.length || 0}</strong> custom questions</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-gray-100">
                    {!tpl.is_default && (
                      <Button size="sm" variant="outline" onClick={() => handleSetDefault(tpl)}>
                        Set Default
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => editTemplate(tpl)} className="gap-1">
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => duplicateTemplate(tpl)} title="Duplicate">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(tpl)} className="text-red-600 hover:bg-red-50" title="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Niche Template Library */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">Industry Template Library</h3>
            <p className="text-xs text-gray-500">
              Showing templates for <strong>{selectedNiche === 'all' ? 'All Industries' : NICHE_LABELS[selectedNiche]}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedNiche('all')}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                selectedNiche === 'all'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              All
            </button>
            {(Object.keys(NICHE_LABELS) as BusinessNiche[]).map((n) => (
              <button
                key={n}
                onClick={() => setSelectedNiche(n)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  selectedNiche === n
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {NICHE_LABELS[n]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visiblePresets.map((preset) => (
            <Card key={preset.key} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <Badge variant="default" className="text-[11px]">
                    {NICHE_LABELS[preset.niche]}
                  </Badge>
                  {preset.niche === businessNiche && (
                    <Badge variant="info" className="text-[10px]">Recommended</Badge>
                  )}
                </div>
                <CardTitle className="text-base mt-2">{preset.name}</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {preset.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
                      Rating Categories ({preset.ratingCategories.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {preset.ratingCategories.map((cat) => (
                        <span
                          key={cat}
                          className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-700"
                        >
                          <Star className="h-2.5 w-2.5 text-amber-500" />
                          {cat}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
                      Structured Questions ({preset.questions.length})
                    </p>
                    <ul className="text-xs text-gray-600 space-y-1">
                      {preset.questions.map((q) => (
                        <li key={q.id} className="truncate">• {q.label}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-gray-100">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => startFromPreset(preset, true)}
                  >
                    Use &amp; Customize
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startFromPreset(preset, false)}
                    title="Save as custom copy"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
