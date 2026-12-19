import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Udaan Finance ErrorBoundary caught:', error, info.componentStack);
    const msg = error?.message || '';
    const isStaleBundleError =
      /Cannot read properties of null \(reading 'use(State|Effect|Ref|Memo|Callback|Context)'\)|Invalid hook call|Failed to fetch dynamically imported module|Outdated Optimize Dep|Loading chunk/i.test(
        msg
      );
    if (isStaleBundleError && typeof window !== 'undefined') {
      try {
        const guardKey = 'udaan_stale_bundle_reloaded';
        if (!window.sessionStorage.getItem(guardKey)) {
          window.sessionStorage.setItem(guardKey, '1');
          window.location.reload();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl border border-rose-200 dark:border-rose-800 shadow-xl p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 block">
                Udaan Finance · Session Recovery
              </span>
              <h1 className="text-lg font-black text-slate-900 dark:text-white">
                Temporary Display Error
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Your saved loan files and profile remain safe. Please reload to resume cleanly.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[44px] px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Udaan Finance</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
