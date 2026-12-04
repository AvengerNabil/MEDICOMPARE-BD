'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { WifiOff, RefreshCw, Activity, ShieldAlert, Home } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export default function OfflinePage() {
  const { locale } = useLanguage();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      window.location.replace('/');
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  const handleRetry = () => {
    setRetrying(true);
    if (navigator.onLine) {
      window.location.replace('/');
    } else {
      setTimeout(() => {
        window.location.reload();
      }, 400);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-bg px-4 py-12 text-brand-text">
      <div className="w-full max-w-md rounded-2xl border border-brand-border bg-white p-8 text-center shadow-elevated">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-teal to-brand-navy shadow-md">
          <WifiOff className="h-8 w-8 text-brand-mint" />
        </div>

        <div className="mb-2 inline-flex items-center space-x-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 border border-amber-200">
          <Activity className="h-3.5 w-3.5 text-amber-600" />
          <span>MediCompare BD</span>
        </div>

        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-navy">
          {locale === 'bn' ? 'আপনি বর্তমানে অফলাইনে আছেন' : 'You Are Currently Offline'}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-brand-muted">
          {locale === 'bn'
            ? '২১,৬৪৬+ ঔষধের লাইভ মূল্য এবং তুলনা দেখতে ইন্টারনেট সংযোগ প্রয়োজন। সংযোগ ফিরে এলেই অ্যাপটি স্বয়ংক্রিয়ভাবে চালু হয়ে যাবে।'
            : 'An active internet connection is required to fetch real-time prices across 21,646+ DGDA-aligned medicines. The app will automatically reconnect once you are back online.'}
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="flex flex-1 items-center justify-center space-x-2 rounded-xl bg-brand-teal px-5 py-3 text-sm font-semibold text-white shadow-card transition-all hover:bg-brand-tealHover active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
            <span>{locale === 'bn' ? 'পুনরায় চেষ্টা করুন' : 'Retry Connection'}</span>
          </button>

          <Link
            href="/"
            className="flex items-center justify-center space-x-2 rounded-xl border border-brand-border bg-slate-50 px-4 py-3 text-sm font-semibold text-brand-text transition-colors hover:bg-slate-100"
          >
            <Home className="h-4 w-4 text-brand-teal" />
            <span>{locale === 'bn' ? 'হোম' : 'Home'}</span>
          </Link>
        </div>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs text-slate-600 flex items-start space-x-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
          <span>
            {locale === 'bn'
              ? 'সতর্কতা: অফলাইনে থাকাকালীন পুরনো বা আনভেরিফায়েড দামের ওপর নির্ভর করবেন না। যেকোনো ওষুধ পরিবর্তনের আগে রেজিস্টার্ড চিকিৎসকের পরামর্শ নিন।'
              : 'Safety Note: Never rely on stale offline pricing for clinical decisions. Always consult a registered physician before changing prescribed medicines.'}
          </span>
        </div>
      </div>
    </div>
  );
}
