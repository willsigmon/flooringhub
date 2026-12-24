(() => {
  "use strict";

  const PRODUCTION_HOSTS = new Set(["flooringhubnc.com", "www.flooringhubnc.com"]);
  const BOT_UA_RE = /bot|crawler|spider|crawling|headlesschrome|lighthouse|pagespeed|prerender/i;

  const IGNORE_ERRORS = [
    "ResizeObserver loop limit exceeded",
    "ResizeObserver loop completed with undelivered notifications",
    "Non-Error promise rejection captured",
    /^Script error\.?$/,
    /Hydration failed because/,
    /There was an error while hydrating/,
    /Text content does not match server-rendered HTML/,
    /Minified React error #(418|423|425)/,
    /AbortError/
  ];

  const DENY_URLS = [
    /extensions\//i,
    /^chrome(-extension)?:\/\//i,
    /^moz-extension:\/\//i,
    /^safari(-web)?-extension:\/\//i,
    /googletagmanager\.com/i,
    /connect\.facebook\.net/i,
    /static\.cloudflareinsights\.com/i
  ];

  function resolveEnvironment(hostname) {
    const host = typeof hostname === "string" ? hostname.toLowerCase() : "";
    if (PRODUCTION_HOSTS.has(host)) {
      return "production";
    }
    if (host.endsWith(".vercel.app")) {
      return "preview";
    }
    return "development";
  }

  function isLocalHost(hostname) {
    const host = typeof hostname === "string" ? hostname.toLowerCase() : "";
    return host === "localhost" || host === "127.0.0.1" || host.endsWith(".local");
  }

  function shouldDropEvent(hostname, userAgent) {
    if (isLocalHost(hostname)) {
      return true;
    }
    if (typeof userAgent === "string" && BOT_UA_RE.test(userAgent)) {
      return true;
    }
    return false;
  }

  function createSentryConfig(hostname, userAgent) {
    return {
      environment: resolveEnvironment(hostname),
      sampleRate: 1.0,
      tracesSampleRate: 0.1,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      sendDefaultPii: false,
      initialScope: {
        tags: {
          client: "flooring-hub",
          tier: "2"
        }
      },
      ignoreErrors: IGNORE_ERRORS,
      denyUrls: DENY_URLS,
      beforeSend(event) {
        const currentHost =
          typeof hostname === "string"
            ? hostname
            : typeof window !== "undefined" && window.location
              ? window.location.hostname
              : "";
        const currentUA =
          typeof userAgent === "string"
            ? userAgent
            : typeof navigator !== "undefined" && navigator.userAgent
              ? navigator.userAgent
              : "";
        if (shouldDropEvent(currentHost, currentUA)) {
          return null;
        }
        return event;
      }
    };
  }

  if (typeof window !== "undefined") {
    window.sentryOnLoad = function () {
      if (!window.Sentry || typeof window.Sentry.init !== "function") {
        return;
      }
      const hostname = window.location ? window.location.hostname : "";
      const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
      window.Sentry.init(createSentryConfig(hostname, userAgent));
    };
  }

  const api = {
    IGNORE_ERRORS,
    DENY_URLS,
    resolveEnvironment,
    isLocalHost,
    shouldDropEvent,
    createSentryConfig
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
