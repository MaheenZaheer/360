import Link from 'next/link';
import { MessageSquareHeart, WifiOff, RefreshCw } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
          <WifiOff className="h-7 w-7" />
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
          <MessageSquareHeart className="h-4 w-4" />
          Feedback360
        </div>
        <h1 className="text-xl font-bold text-slate-900">You&apos;re currently offline</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Reconnect to the internet to sync live reviews, run AI analysis, or download fresh reports.
        </p>
        <div className="pt-2 flex justify-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            <RefreshCw className="h-4 w-4" />
            Try Again
          </Link>
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            Demo Mode
          </Link>
        </div>
      </div>
    </div>
  );
}
