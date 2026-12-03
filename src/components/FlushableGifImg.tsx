import { useEffect, useRef } from "react";
import type { ImgHTMLAttributes } from "react";

const BLANK_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/**
 * Image element that clears its decoded bitmap buffer on unmount so Chromium
 * immediately reclaims multi-frame GIF memory when virtualized rows leave view.
 */
export function FlushableGifImg(props: ImgHTMLAttributes<HTMLImageElement>) {
  const ref = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    return () => {
      if (el) {
        el.src = BLANK_PIXEL;
        el.removeAttribute("src");
      }
    };
  }, []);

  return <img ref={ref} {...props} />;
}
