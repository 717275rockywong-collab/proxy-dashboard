import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '前端渲染時發生非預期錯誤',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is already surfaced in fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0B0D11] p-6 text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141820] p-6 shadow-xl">
            <h1 className="text-[17px] font-semibold text-rose-400">儀表板發生錯誤</h1>
            <p className="mt-2 break-words text-[13px] text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-[#3B82F6] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#2563EB]"
            >
              重新載入頁面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
