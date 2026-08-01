// Turns a thrown fetch error (status 0 for network/CORS failures, or an
// HTTP status code) into a structured, honest diagnosis instead of a
// generic "something went wrong". This is what the diagnostics panel and
// the dashboard's inline error badges both read from.

export function classify(status) {
  if (status === 0) return "network_or_cors";
  if (status === 402) return "payment_required_pro_tier";
  if (status === 404) return "not_found_check_slug_or_endpoint";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "auth_or_forbidden";
  if (status === 501) return "no_official_api_wired";
  if (status >= 500) return "upstream_server_error";
  if (status >= 400) return "client_error";
  return "unknown";
}

export function normalizeError(err, source) {
  const status = err?.status ?? 0;
  return {
    source,
    status,
    cause: classify(status),
    message: err?.message || "Request failed",
    body: err?.body,
    url: err?.url,
  };
}
