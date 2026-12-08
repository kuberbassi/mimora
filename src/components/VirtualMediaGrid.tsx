import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

interface VirtualMediaGridProps<T> {
  items: T[];
  variant: "main" | "picker";
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  activeIndex?: number;
  overscanRows?: number;
  hasMore?: boolean;
  onEndReached?: () => void;
  paginationKey?: string;
  footer?: ReactNode;
}

function resolveColumns(width: number, variant: "main" | "picker"): number {
  if (variant === "picker") return 4;
  if (width >= 960) return 5;
  if (width >= 700) return 4;
  if (width >= 480) return 3;
  return 2;
}

/**
 * Row-windowed grid that renders visible rows plus a small overscan buffer,
 * automatically unloading offscreen tiles while keeping exact scroll height.
 */
export function VirtualMediaGrid<T>({
  items,
  variant,
  getKey,
  renderItem,
  scrollContainerRef,
  activeIndex,
  overscanRows = 1,
  hasMore = false,
  onEndReached,
  paginationKey,
  footer,
}: VirtualMediaGridProps<T>) {
  const internalScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = scrollContainerRef ?? internalScrollRef;
  const contentRef = useRef<HTMLDivElement | null>(null);
  const onEndReachedRef = useRef(onEndReached);
  onEndReachedRef.current = onEndReached;
  const lastEndTriggerLenRef = useRef<number>(-1);
  const paginationKeyRef = useRef(paginationKey);
  if (paginationKeyRef.current !== paginationKey) {
    paginationKeyRef.current = paginationKey;
    lastEndTriggerLenRef.current = -1;
  }

  const [metrics, setMetrics] = useState({
    width: variant === "picker" ? 640 : 880,
    viewportHeight: variant === "picker" ? 360 : 560,
    scrollTop: 0,
  });

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;

    let rafId = 0;
    const syncScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const nextTop = scroller.scrollTop;
        const nextHeight = scroller.clientHeight;
        setMetrics((prev) =>
          Math.abs(prev.scrollTop - nextTop) < 8 && prev.viewportHeight === nextHeight
            ? prev
            : { ...prev, scrollTop: nextTop, viewportHeight: nextHeight }
        );
      });
    };

    const ro = new ResizeObserver(() => {
      const nextWidth = content.clientWidth;
      const nextHeight = scroller.clientHeight;
      if (nextWidth <= 0 || nextHeight <= 0) return;
      setMetrics((prev) =>
        prev.width === nextWidth && prev.viewportHeight === nextHeight
          ? prev
          : {
              ...prev,
              width: nextWidth,
              viewportHeight: nextHeight,
            }
      );
    });

    ro.observe(content);
    ro.observe(scroller);
    scroller.addEventListener("scroll", syncScroll, { passive: true });
    syncScroll();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      scroller.removeEventListener("scroll", syncScroll);
    };
  }, [scrollRef]);

  const gap = variant === "picker" ? 10 : 14;
  const aspect = variant === "picker" ? 1 : 4 / 3;
  const cols = resolveColumns(metrics.width, variant);
  const colWidth = Math.max(80, (metrics.width - gap * (cols - 1)) / cols);
  const cardHeight = colWidth / aspect;
  const rowStride = cardHeight + gap;

  const totalRows = Math.ceil(items.length / cols);
  const maxRow = Math.max(0, totalRows - 1);
  const maxScrollTop = Math.max(0, totalRows * rowStride - metrics.viewportHeight);
  const clampedScrollTop = Math.min(metrics.scrollTop, maxScrollTop);

  const firstVisibleRow = Math.min(maxRow, Math.max(0, Math.floor(clampedScrollTop / rowStride)));
  const visibleRowCount = Math.max(1, Math.ceil(metrics.viewportHeight / rowStride));

  const startRow = Math.min(maxRow, Math.max(0, firstVisibleRow - overscanRows));
  const endRow = Math.max(
    startRow,
    Math.min(maxRow, firstVisibleRow + visibleRowCount + overscanRows)
  );
  const activeItemKey =
    activeIndex !== undefined && items[activeIndex]
      ? getKey(items[activeIndex], activeIndex)
      : null;
  const prevActiveRef = useRef<{ index: number | undefined; key: string | null }>({
    index: activeIndex,
    key: activeItemKey,
  });

  // Only adjust scroll when the active keyboard selection itself moves; never snap
  // back to activeIndex (e.g. row 0) when pagination appends items or layout updates.
  useEffect(() => {
    const scroller = scrollRef.current;
    const prev = prevActiveRef.current;
    prevActiveRef.current = { index: activeIndex, key: activeItemKey };

    if (
      activeIndex === undefined ||
      activeIndex < 0 ||
      !scroller ||
      items.length === 0 ||
      (activeIndex === prev.index && activeItemKey === prev.key)
    ) {
      return;
    }
    const row = Math.floor(activeIndex / cols);
    const rowTop = row * rowStride;
    const rowBottom = rowTop + cardHeight;
    if (rowTop < scroller.scrollTop) {
      scroller.scrollTop = Math.max(0, rowTop - 8);
    } else if (rowBottom > scroller.scrollTop + scroller.clientHeight) {
      scroller.scrollTop = Math.max(0, rowBottom - scroller.clientHeight + 16);
    }
  }, [activeIndex, activeItemKey, cols, rowStride, cardHeight, scrollRef, items.length]);

  useEffect(() => {
    if (!hasMore || totalRows === 0) {
      if (items.length === 0) lastEndTriggerLenRef.current = -1;
      return;
    }
    if (endRow >= totalRows - 4 && lastEndTriggerLenRef.current !== items.length) {
      lastEndTriggerLenRef.current = items.length;
      onEndReachedRef.current?.();
    }
  }, [endRow, totalRows, hasMore, items.length, paginationKey]);

  const topSpacer = startRow * rowStride;
  const bottomSpacer = Math.max(0, (totalRows - 1 - endRow) * rowStride);

  const visibleStartIdx = startRow * cols;
  const visibleEndIdx = Math.min(items.length, (endRow + 1) * cols);
  const windowItems = items.length === 0 ? [] : items.slice(visibleStartIdx, visibleEndIdx);

  return (
    <div
      ref={scrollRef}
      style={{ overflowAnchor: "none" }}
      className={
        variant === "picker"
          ? "relative z-10 flex-1 overflow-y-auto overscroll-contain p-3.5"
          : "flex-1 overflow-y-auto overscroll-contain px-1 pt-1 pr-2"
      }
    >
      <div ref={contentRef} style={{ overflowAnchor: "none" }} className="w-full pb-4">
        <div style={{ height: topSpacer }} aria-hidden="true" />
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gap: `${gap}px`,
          }}
        >
          {windowItems.map((item, offset) => {
            const index = visibleStartIdx + offset;
            return (
              <div key={getKey(item, index)} className="min-w-0">
                {renderItem(item, index)}
              </div>
            );
          })}
        </div>
        <div style={{ height: bottomSpacer }} aria-hidden="true" />
        {footer}
      </div>
    </div>
  );
}
