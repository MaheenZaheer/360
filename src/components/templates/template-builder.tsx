'use client';

import React, { useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NICHE_LABELS } from '@/lib/niche-templates';
import { REVIEW_TEMPLATES, type TemplateId } from '@/lib/templates';
import type { BusinessNiche, QuestionType, TemplateQuestion } from '@/lib/types';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Eye,
  Star,
  X,
} from 'lucide-react';

export interface TemplateDraft {
  id?: string;
  name: string;
  description: string;
  niche: BusinessNiche;
  visual_theme: TemplateId;
  rating_categories: string[];
  questions: TemplateQuestion[];
  include_recommend: boolean;
  privacy_notice: string;
  is_default?: boolean;
  source_preset_key?: string | null;
}

interface TemplateBuilderProps {
  initial: TemplateDraft;
  saving?: boolean;
  onSave: (draft: TemplateDraft) => Promise<void> | void;
  onCancel: () => void;
}

export function TemplateBuilder({ initial, saving, onSave, onCancel }: TemplateBuilderProps) {
  const [draft, setDraft] = useState<TemplateDraft>(initial);
  const [newCategory, setNewCategory] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  const addCategory = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (draft.rating_categories.includes(trimmed)) return;
    setDraft((prev) => ({
      ...prev,
      rating_categories: [...prev.rating_categories, trimmed],
    }));
    setNewCategory('');
  };

  const removeCategory = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      rating_categories: prev.rating_categories.filter((_, i) => i !== idx),
    }));
  };

  const moveCategory = (idx: number, dir: -1 | 1) => {
    const next = [...draft.rating_categories];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft((prev) => ({ ...prev, rating_categories: next }));
  };

  const addQuestion = () => {
    const q: TemplateQuestion = {
      id: `q_${Date.now()}`,
      label: 'New question',
      type: 'text',
      required: false,
      placeholder: 'Customer answer...',
    };
    setDraft((prev) => ({ ...prev, questions: [...prev.questions, q] }));
  };

  const updateQuestion = (idx: number, patch: Partial<TemplateQuestion>) => {
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  const removeQuestion = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== idx),
    }));
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const next = [...draft.questions];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft((prev) => ({ ...prev, questions: next }));
  };

  const theme = REVIEW_TEMPLATES[draft.visual_theme] || REVIEW_TEMPLATES.default;

  return (
    <Card className="border-indigo-200">
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-gray-100">
        <div>
          <CardTitle>{draft.id ? 'Edit Review Template' : 'Build / Customize Review Template'}</CardTitle>
          <CardDescription>
            Customize rating categories, structured questions, order, required fields, and privacy notice. Customer email is always required.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowPreview((p) => !p)} className="gap-1.5">
            <Eye className="h-4 w-4" />
            {showPreview ? 'Hide Preview' : 'Preview Form'}
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-6 space-y-6">
        <div className={`grid gap-6 ${showPreview ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
          {/* Editor Column */}
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Template Name"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Weekend Dinner Survey"
                required
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Business Niche</label>
                <select
                  value={draft.niche}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, niche: e.target.value as BusinessNiche }))
                  }
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  {(Object.keys(NICHE_LABELS) as BusinessNiche[]).map((n) => (
                    <option key={n} value={n}>
                      {NICHE_LABELS[n]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Description"
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Short summary of what this template measures"
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Visual Style</label>
                <select
                  value={draft.visual_theme}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, visual_theme: e.target.value as TemplateId }))
                  }
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  {(Object.keys(REVIEW_TEMPLATES) as TemplateId[]).map((t) => (
                    <option key={t} value={t}>
                      {REVIEW_TEMPLATES[t].name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Rating Categories */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">Rating Categories ({draft.rating_categories.length})</p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                  placeholder="Add category e.g. Food Quality, Waiting Time..."
                  className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                <Button type="button" variant="outline" size="sm" onClick={addCategory} className="gap-1">
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>
              <div className="space-y-1.5">
                {draft.rating_categories.map((cat, idx) => (
                  <div
                    key={`${cat}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm"
                  >
                    <span className="font-medium text-gray-800">{cat}</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => moveCategory(idx, -1)} className="p-1 text-gray-400 hover:text-gray-700" aria-label="Move up">
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => moveCategory(idx, 1)} className="p-1 text-gray-400 hover:text-gray-700" aria-label="Move down">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => removeCategory(idx)} className="p-1 text-red-500 hover:text-red-700" aria-label="Remove">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Structured Questions */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">Custom Questions ({draft.questions.length})</p>
                <Button type="button" variant="outline" size="sm" onClick={addQuestion} className="gap-1">
                  <Plus className="h-4 w-4" />
                  Add Question
                </Button>
              </div>
              <div className="space-y-3">
                {draft.questions.map((q, idx) => (
                  <div key={q.id} className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={q.label}
                        onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                        className="flex-1 px-2.5 py-1.5 text-sm font-medium bg-white border border-gray-300 rounded-lg"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => moveQuestion(idx, -1)} className="p-1 text-gray-400 hover:text-gray-700">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => moveQuestion(idx, 1)} className="p-1 text-gray-400 hover:text-gray-700">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => removeQuestion(idx)} className="p-1 text-red-500 hover:text-red-700">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <select
                        value={q.type}
                        onChange={(e) => updateQuestion(idx, { type: e.target.value as QuestionType })}
                        className="px-2 py-1 border border-gray-300 rounded bg-white"
                      >
                        <option value="text">Short Text</option>
                        <option value="textarea">Long Text</option>
                        <option value="select">Multiple Choice</option>
                        <option value="boolean">Yes / No</option>
                      </select>
                      <label className="flex items-center gap-1.5 text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>
                    {q.type === 'select' && (
                      <input
                        type="text"
                        value={(q.options || []).join(', ')}
                        onChange={(e) =>
                          updateQuestion(idx, {
                            options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        placeholder="Comma-separated options, e.g. Dine-in, Takeaway, Delivery"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Privacy Notice & Toggles */}
            <div className="space-y-3 pt-2 border-t border-gray-100">
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.include_recommend}
                  onChange={(e) => setDraft((prev) => ({ ...prev, include_recommend: e.target.checked }))}
                />
                Include &quot;Would you recommend us?&quot; toggle
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.is_default)}
                  onChange={(e) => setDraft((prev) => ({ ...prev, is_default: e.target.checked }))}
                />
                Set as default template for my business review link
              </label>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Privacy Notice (displayed near customer email)</label>
                <textarea
                  rows={2}
                  value={draft.privacy_notice}
                  onChange={(e) => setDraft((prev) => ({ ...prev, privacy_notice: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button onClick={() => onSave(draft)} loading={saving} disabled={!draft.name.trim()} className="gap-2">
                <Save className="h-4 w-4" />
                Save Template
              </Button>
            </div>
          </div>

          {/* Live Preview Column */}
          {showPreview && (
            <div className={`rounded-2xl p-6 border border-gray-200 ${theme.styles.pageWrapper}`}>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-3 text-center">
                Customer-Facing Live Preview
              </p>
              <div className={theme.styles.cardWrapper}>
                <h4 className={`text-lg font-bold text-center mb-1 ${theme.styles.titleClass}`}>
                  {draft.name || 'Untitled Template'}
                </h4>
                <p className={`text-xs text-center mb-5 ${theme.styles.descClass}`}>
                  {draft.description || 'Please share your experience with us.'}
                </p>

                <div className="space-y-4">
                  <div className="text-center">
                    <p className={`text-xs font-semibold mb-1.5 ${theme.styles.ratingLabel}`}>
                      Overall Rating *
                    </p>
                    <div className="flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`h-6 w-6 ${n <= 4 ? theme.styles.starActive : theme.styles.starInactive}`} />
                      ))}
                    </div>
                  </div>

                  {draft.rating_categories.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <p className={`text-xs font-semibold ${theme.styles.ratingLabel}`}>Rate Specific Areas</p>
                      {draft.rating_categories.map((cat) => (
                        <div key={cat} className="flex items-center justify-between text-xs">
                          <span className={theme.styles.inputLabel}>{cat}</span>
                          <div className="flex gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star key={n} className={`h-3.5 w-3.5 ${theme.styles.starInactive}`} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {draft.questions.map((q) => (
                    <div key={q.id} className="space-y-1">
                      <p className={`text-xs font-medium ${theme.styles.inputLabel}`}>
                        {q.label} {q.required ? '*' : ''}
                      </p>
                      <div className={`h-8 rounded border px-2.5 flex items-center text-[11px] opacity-60 ${theme.styles.inputClass}`}>
                        {q.type === 'select'
                          ? (q.options || []).join(' / ') || 'Select option...'
                          : q.type === 'boolean'
                          ? 'Yes / No'
                          : q.placeholder || 'Customer response...'}
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 border-t border-gray-100 space-y-1">
                    <p className={`text-xs font-medium ${theme.styles.inputLabel}`}>Your Email *</p>
                    <div className={`h-8 rounded border px-2.5 flex items-center text-[11px] opacity-60 ${theme.styles.inputClass}`}>
                      you@email.com
                    </div>
                    <p className="text-[10px] opacity-60">{draft.privacy_notice}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
