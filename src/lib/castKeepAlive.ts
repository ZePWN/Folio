// Built-in Google Cast Receiver SDK keep-alive for Nest Hub & Chromecast displays.
// When Folio is cast directly via DashCast (force=true), starting CastReceiverContext
// with disableIdleTimeout: true prevents Google's 10-minute idle timeout without recasting.

interface CastReceiverContextLike {
  start(options?: { disableIdleTimeout?: boolean; statusText?: string }): void;
}

interface CastGlobal {
  framework?: {
    CastReceiverContext?: {
      getInstance(): CastReceiverContextLike;
    };
  };
}

declare global {
  interface Window {
    cast?: CastGlobal;
  }
}

const CAF_RECEIVER_SDK_URL =
  'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js';

let keepAliveInitialized = false;
let sdkLoading = false;

export function isCastReceiverEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (window.cast) return true;
  return /CrKey|Fuchsia/i.test(navigator.userAgent || '');
}

function startReceiverContext(): void {
  if (keepAliveInitialized) return;
  try {
    const context = window.cast?.framework?.CastReceiverContext?.getInstance();
    if (!context) return;
    context.start({
      disableIdleTimeout: true,
      statusText: 'Folio',
    });
    keepAliveInitialized = true;
  } catch {
    // Gracefully ignore when not running inside a native Cast receiver shell
  }
}

export function activateCastKeepAlive(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (keepAliveInitialized || sdkLoading) return;

  if (window.cast?.framework?.CastReceiverContext) {
    startReceiverContext();
    return;
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    `script[src="${CAF_RECEIVER_SDK_URL}"]`
  );
  if (existingScript) {
    existingScript.addEventListener('load', startReceiverContext, { once: true });
    return;
  }

  sdkLoading = true;
  const script = document.createElement('script');
  script.src = CAF_RECEIVER_SDK_URL;
  script.async = true;
  script.onload = () => {
    sdkLoading = false;
    startReceiverContext();
  };
  script.onerror = () => {
    sdkLoading = false;
  };
  document.head.appendChild(script);
}
