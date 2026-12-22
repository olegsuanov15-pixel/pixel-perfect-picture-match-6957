import { useEffect, useRef } from 'react';

const siteKey = import.meta.env['VITE_TURNSTILE_SITE_KEY'] as string | undefined;

export function captchaEnabled() {
  return Boolean(siteKey);
}

export function CaptchaField({ onToken }: { onToken: (token: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!siteKey || !host.current) return;
    const node = host.current;
    let widget: string | undefined;
    const render = () => {
      const turnstile = (window as unknown as { turnstile?: { render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void }) => string; remove: (id: string) => void } }).turnstile;
      if (!turnstile) return;
      widget = turnstile.render(node, { sitekey: siteKey, callback: onToken });
    };
    const existing = document.querySelector('script[data-turnstile]');
    if (existing) render();
    else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.dataset['turnstile'] = '1';
      script.onload = render;
      document.head.appendChild(script);
    }
    return () => {
      const turnstile = (window as unknown as { turnstile?: { remove: (id: string) => void } }).turnstile;
      if (widget && turnstile) turnstile.remove(widget);
    };
  }, [onToken]);
  if (!siteKey) return null;
  return <div ref={host} className="my-3" />;
}
