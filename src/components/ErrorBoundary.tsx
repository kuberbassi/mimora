import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { ArrowCounterClockwise, WarningCircle } from "@phosphor-icons/react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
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

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-white/80">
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
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white"
          >
            <ArrowCounterClockwise size={13} weight="bold" />
            Reload View
          </button>
        </div>
      </div>
    );
  }
}
