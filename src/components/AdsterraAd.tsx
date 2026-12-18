import React, { useEffect, useRef, useState } from 'react';
import { useCurrentLang } from '../utils/i18n';

interface BannerProps {
  adKey: string;
  width: number;
  height: number;
  /** Optional CSS media query to mount only on matching viewports (e.g. "(min-width: 768px)") */
  mediaQuery?: string;
  className?: string;
}

/**
 * Renders an Adsterra iframe-based banner safely inside a dedicated same-origin
 * srcDoc iframe so multiple banners never collide on global `window.atOptions`
 * or `document.write`.
 */
export const AdsterraBanner: React.FC<BannerProps> = ({
  adKey,
  width,
  height,
  mediaQuery,
  className = '',
}) => {
  const [lang] = useCurrentLang();
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!mediaQuery) {
      setMatches(true);
      return;
    }

    const mql = window.matchMedia(mediaQuery);
    const update = () => setMatches(mql.matches);
    update();

    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [mediaQuery]);

  if (!matches) return null;

  const srcDoc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: transparent;
        display: flex;
        justify-content: center;
        align-items: center;
      }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${adKey}',
        'format' : 'iframe',
        'height' : ${height},
        'width' : ${width},
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="https://bellnewyork.org/22/${adKey}"></script>
  </body>
</html>`;

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <span className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-600 mb-1 select-none">
        {lang === 'en' ? 'Sponsored' : '赞助推广'}
      </span>
      <div
        className="overflow-hidden rounded-xl bg-slate-100/60 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/5 flex items-center justify-center"
        style={{ width: `${width}px`, height: `${height}px`, maxWidth: '100%' }}
      >
        <iframe
          title={`Adsterra Banner ${width}x${height}`}
          srcDoc={srcDoc}
          width={width}
          height={height}
          scrolling="no"
          frameBorder={0}
          loading="lazy"
          className="border-0 block"
          style={{ width: `${width}px`, height: `${height}px` }}
        />
      </div>
    </div>
  );
};

/**
 * Renders the Adsterra Native Banner inside an isolated same-origin srcDoc iframe
 * so up to 3 instances can coexist on the same page without `#container-...` ID collisions,
 * and auto-resizes to fit the loaded native creative.
 */
export const AdsterraNativeBanner: React.FC<{ slotIndex: number }> = ({ slotIndex }) => {
  const [lang] = useCurrentLang();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameHeight, setFrameHeight] = useState(110);

  const srcDoc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        overflow: hidden;
        font-family: system-ui, -apple-system, sans-serif;
      }
    </style>
  </head>
  <body>
    <script async fetchpriority="high" data-cfasync="false" src="https://bellnewyork.org/21/27e0a39cafdb37c24ff61a6dc71a5e3c"></script>
    <div id="container-27e0a39cafdb37c24ff61a6dc71a5e3c"></div>
  </body>
</html>`;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let observer: ResizeObserver | null = null;

    const syncHeight = () => {
      try {
        const body = iframe.contentDocument?.body;
        if (!body) return;
        const measured = body.scrollHeight;
        if (measured > 20) {
          setFrameHeight(measured);
        }
      } catch {
        // Ignore cross-origin access if redirected
      }
    };

    const handleLoad = () => {
      syncHeight();
      try {
        const body = iframe.contentDocument?.body;
        if (body && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(syncHeight);
          observer.observe(body);
        }
      } catch {
        // Ignore
      }
    };

    iframe.addEventListener('load', handleLoad);
    return () => {
      iframe.removeEventListener('load', handleLoad);
      if (observer) observer.disconnect();
    };
  }, []);

  return (
    <div className="rounded-2xl bg-slate-50/80 dark:bg-white/[0.015] border border-slate-200/80 dark:border-white/[0.06] px-4 py-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
          {lang === 'en' ? 'Sponsored' : '赞助推广'}
        </span>
      </div>
      <iframe
        ref={iframeRef}
        title={`Sponsored Native Slot ${slotIndex}`}
        srcDoc={srcDoc}
        scrolling="no"
        frameBorder={0}
        loading="lazy"
        className="w-full border-0 block transition-[height] duration-200"
        style={{ height: `${frameHeight}px` }}
      />
    </div>
  );
};

/**
 * Responsive bottom banner: 728x90 on desktop (>= 768px), 320x50 on mobile (< 768px).
 */
export const ResponsiveBottomBanner: React.FC = () => {
  return (
    <div className="w-full pt-8 mt-8 border-t border-slate-200/60 dark:border-white/5 flex justify-center">
      <AdsterraBanner
        adKey="f15e87037d1086f94ef370e9ca751391"
        width={728}
        height={90}
        mediaQuery="(min-width: 768px)"
      />
      <AdsterraBanner
        adKey="3f9fe6714a71537c865fa7f8cdec7cce"
        width={320}
        height={50}
        mediaQuery="(max-width: 767px)"
      />
    </div>
  );
};
