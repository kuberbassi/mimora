import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowCounterClockwise, WarningCircle, X } from "@phosphor-icons/react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fullScreen?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("UI ErrorBoundary caught error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  private handleCloseWindow = () => {
    try {
      const win = getCurrentWindow();
      win.hide().catch(() => win.close().catch(() => {}));
    } catch {
      // Ignore outside Tauri runtime
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const wrapperClass = this.props.fullScreen
      ? "flex h-screen w-screen flex-col items-center justify-center rounded-[26px] liquid-shell p-6 text-center text-white/80"
      : "flex flex-1 flex-col items-center justify-center p-6 text-center text-white/80";

    return (
      <div className={wrapperClass}>
        <div className="liquid-surface max-w-md rounded-3xl p-6 space-y-3 border border-rose-400/20">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/20 text-rose-300">
            <WarningCircle size={22} weight="duotone" />
          </div>
          <h3 className="text-sm font-semibold text-white">
            {this.props.fallbackTitle ?? "Something went wrong in this view"}
          </h3>
          {this.state.message && (
            <p className="text-[11px] leading-relaxed text-white/55 break-words">
              {this.state.message}
            </p>
          )}
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white"
            >
              <ArrowCounterClockwise size={13} weight="bold" />
              Reload View
            </button>
            {this.props.fullScreen && (
              <button
                type="button"
                onClick={this.handleCloseWindow}
                className="inline-flex items-center gap-1.5 rounded-full liquid-pill px-4 py-1.5 text-xs font-semibold text-white/85"
              >
                <X size={13} weight="bold" />
                Close Window
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
