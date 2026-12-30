// Built-in Google Cast Receiver SDK keep-alive for Nest Hub & Chromecast displays.
// When Folio is cast directly via DashCast (force=true), starting CastReceiverContext
// with disableIdleTimeout: true prevents Google's 10-minute idle timeout without recasting.
// skipPlayersLoad/skipMplLoad/skipShakaLoad avoid loading heavy media player libraries on 1 GB Nest Hubs.

interface CastReceiverOptionsLike {
  disableIdleTimeout?: boolean;
  skipPlayersLoad?: boolean;
  skipMplLoad?: boolean;
  skipShakaLoad?: boolean;
  statusText?: string;
}

interface CastReceiverContextLike {
  start(options?: CastReceiverOptionsLike): void;
}

interface CastGlobal {
  framework?: {
    CastReceiverOptions?: new () => CastReceiverOptionsLike;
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

function isEmbeddedInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin iframe
    return true;
  }
}

function startReceiverContext(): void {
  if (keepAliveInitialized) return;
  try {
    const framework = window.cast?.framework;
    const context = framework?.CastReceiverContext?.getInstance();
    if (!context) return;

    const options: CastReceiverOptionsLike = framework?.CastReceiverOptions
      ? new framework.CastReceiverOptions()
      : {};
    options.disableIdleTimeout = true;
    options.skipPlayersLoad = true;
    options.skipMplLoad = true;
    options.skipShakaLoad = true;
    options.statusText = 'Folio';

    context.start(options);
    keepAliveInitialized = true;
  } catch {
    // Gracefully ignore when not running inside a native Cast receiver shell
  }
}

export function activateCastKeepAlive(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (keepAliveInitialized || sdkLoading) return;
  // Never start a competing CastReceiverContext when embedded inside Home Assistant Cast iframe
  if (isEmbeddedInIframe()) return;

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
