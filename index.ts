/**
 * openclaw-exa — Exa neural search plugin for OpenClaw
 *
 * Exposes three tools:
 *   - `exa_search`        — neural/keyword web search with optional content extraction
 *   - `exa_find_similar`  — find pages similar to a given URL
 *   - `exa_get_contents`  — fetch full content from specific URLs
 *
 * API reference: https://docs.exa.ai/reference
 *
 * Config (openclaw.json → plugins.entries.openclaw-exa.config):
 *   apiKey         - Exa API key (or set EXA_API_KEY env var)
 *   numResults     - default number of results, 1-10 (default: 5)
 *   searchType     - "neural" | "keyword" | "auto" (default: "auto")
 *   timeoutSeconds - request timeout in seconds (default: 30)
 */

import { Type } from "@sinclair/typebox";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type PluginApi = {
  pluginConfig?: Record<string, unknown>;
  logger: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
  registerTool: (tool: unknown, opts?: unknown) => void;
  registerService: (svc: unknown) => void;
};

type ExaResult = {
  id: string;
  url: string;
  title?: string;
  score?: number;
  publishedDate?: string;
  author?: string;
  text?: string;
  highlights?: string[];
  summary?: string;
};

type ExaSearchResponse = {
  requestId?: string;
  resolvedSearchType?: string;
  results: ExaResult[];
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const EXA_SEARCH_ENDPOINT   = "https://api.exa.ai/search";
const EXA_SIMILAR_ENDPOINT  = "https://api.exa.ai/findSimilar";
const EXA_CONTENTS_ENDPOINT = "https://api.exa.ai/contents";

const DEFAULT_NUM_RESULTS    = 5;
const MAX_NUM_RESULTS        = 10;
const DEFAULT_SEARCH_TYPE    = "auto";
const DEFAULT_TIMEOUT_SECONDS = 30;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveApiKey(cfg: Record<string, unknown>): string | undefined {
  const fromConfig = typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "";
  const fromEnv    = (process.env.EXA_API_KEY ?? "").trim();
  return fromConfig || fromEnv || undefined;
}

function resolveNumResults(cfg: Record<string, unknown>): number {
  const v = typeof cfg.numResults === "number" ? cfg.numResults : DEFAULT_NUM_RESULTS;
  return Math.max(1, Math.min(MAX_NUM_RESULTS, Math.floor(v)));
}

function resolveSearchType(cfg: Record<string, unknown>): string {
  const v = typeof cfg.searchType === "string" ? cfg.searchType.trim().toLowerCase() : "";
  if (v === "neural" || v === "keyword") return v;
  return DEFAULT_SEARCH_TYPE;
}

function resolveTimeout(cfg: Record<string, unknown>): number {
  const v = typeof cfg.timeoutSeconds === "number" ? cfg.timeoutSeconds : DEFAULT_TIMEOUT_SECONDS;
  return Math.max(5, Math.floor(v));
}

function buildContentsParam(
  includeText: boolean | number | undefined,
  includeHighlights: boolean | undefined,
  includeSummary: boolean | string | undefined,
): Record<string, unknown> | undefined {
  const contents: Record<string, unknown> = {};
  let hasAny = false;

  if (includeText === true) {
    contents.text = true;
    hasAny = true;
  } else if (typeof includeText === "number" && includeText > 0) {
    contents.text = { maxCharacters: Math.floor(includeText) };
    hasAny = true;
  }

  if (includeHighlights === true) {
    contents.highlights = { numSentences: 3, highlightsPerUrl: 3 };
    hasAny = true;
  }

  if (includeSummary === true) {
    contents.summary = true;
    hasAny = true;
  } else if (typeof includeSummary === "string" && includeSummary.trim()) {
    contents.summary = { query: includeSummary.trim() };
    hasAny = true;
  }

  return hasAny ? contents : undefined;
}

function formatResults(results: ExaResult[]): Record<string, unknown>[] {
  return results.map((r) => {
    const out: Record<string, unknown> = {
      url:   r.url   || "",
      title: r.title || "",
    };
    if (r.score       !== undefined) out.score         = r.score;
    if (r.publishedDate)             out.publishedDate = r.publishedDate;
    if (r.author)                    out.author        = r.author;
    if (r.text)                      out.text          = r.text;
    if (r.highlights?.length)        out.highlights    = r.highlights;
    if (r.summary)                   out.summary       = r.summary;
    return out;
  });
}

// ---------------------------------------------------------------------------
// Tool schemas
// ---------------------------------------------------------------------------

const ExaSearchSchema = Type.Object({
  query: Type.String({ description: "Search query." }),
  num_results: Type.Optional(Type.Number({
    description: "Number of results to return (1-10). Default: from config.",
    minimum: 1, maximum: MAX_NUM_RESULTS,
  })),
  type: Type.Optional(Type.String({
    description: '"neural" (semantic/AI), "keyword" (exact match), or "auto". Default: auto.',
  })),
  category: Type.Optional(Type.String({
    description: 'Filter by content category: "news", "tweet", "paper", "github", "pdf", "personalSite", etc.',
  })),
  use_autoprompt: Type.Optional(Type.Boolean({
    description: "Let Exa rephrase the query for better neural results. Default: true for neural.",
  })),
  start_published_date: Type.Optional(Type.String({
    description: 'Filter results published after this date. ISO 8601 format, e.g. "2025-01-01T00:00:00Z".',
  })),
  end_published_date: Type.Optional(Type.String({
    description: 'Filter results published before this date. ISO 8601 format, e.g. "2025-12-31T23:59:59Z".',
  })),
  include_domains: Type.Optional(Type.Array(Type.String(), {
    description: "Restrict results to these domains.",
  })),
  exclude_domains: Type.Optional(Type.Array(Type.String(), {
    description: "Exclude results from these domains.",
  })),
  include_text: Type.Optional(Type.Union([Type.Boolean(), Type.Number()], {
    description: "Include full page text. true = all text, number = max characters.",
  })),
  include_highlights: Type.Optional(Type.Boolean({
    description: "Include relevant sentence highlights from each result.",
  })),
  include_summary: Type.Optional(Type.Union([Type.Boolean(), Type.String()], {
    description: "Include AI summary. true = general summary, string = summary focused on that query.",
  })),
});

const ExaFindSimilarSchema = Type.Object({
  url: Type.String({ description: "URL to find similar pages for." }),
  num_results: Type.Optional(Type.Number({
    description: "Number of similar results to return (1-10). Default: from config.",
    minimum: 1, maximum: MAX_NUM_RESULTS,
  })),
  exclude_source_domain: Type.Optional(Type.Boolean({
    description: "Exclude pages from the same domain as the input URL. Default: true.",
  })),
  category: Type.Optional(Type.String({
    description: 'Filter by content category: "news", "paper", "github", etc.',
  })),
  start_published_date: Type.Optional(Type.String({
    description: "Filter results published after this date (ISO 8601).",
  })),
  end_published_date: Type.Optional(Type.String({
    description: "Filter results published before this date (ISO 8601).",
  })),
  include_domains: Type.Optional(Type.Array(Type.String(), {
    description: "Restrict results to these domains.",
  })),
  exclude_domains: Type.Optional(Type.Array(Type.String(), {
    description: "Exclude results from these domains.",
  })),
  include_text: Type.Optional(Type.Union([Type.Boolean(), Type.Number()], {
    description: "Include full page text. true = all text, number = max characters.",
  })),
  include_highlights: Type.Optional(Type.Boolean({
    description: "Include relevant sentence highlights.",
  })),
  include_summary: Type.Optional(Type.Union([Type.Boolean(), Type.String()], {
    description: "Include AI summary.",
  })),
});

const ExaGetContentsSchema = Type.Object({
  urls: Type.Array(Type.String(), {
    description: "List of URLs to fetch full content from.",
  }),
  include_text: Type.Optional(Type.Union([Type.Boolean(), Type.Number()], {
    description: "Include full page text. true = all text, number = max characters. Default: true.",
  })),
  include_highlights: Type.Optional(Type.Boolean({
    description: "Include relevant sentence highlights.",
  })),
  include_summary: Type.Optional(Type.Union([Type.Boolean(), Type.String()], {
    description: "Include AI summary. true = general, string = focused on that query.",
  })),
});

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

const exaPlugin = {
  id: "openclaw-exa",
  name: "Exa Neural Search",
  description:
    "Neural web search via Exa API. Provides exa_search, exa_find_similar, and exa_get_contents tools.",
  kind: "tools" as const,

  register(api: PluginApi) {
    const cfg    = api.pluginConfig ?? {};
    const apiKey = resolveApiKey(cfg);

    if (!apiKey) {
      api.logger.warn(
        "exa: no API key found. Set EXA_API_KEY env var or plugins.entries.openclaw-exa.config.apiKey. Plugin idle.",
      );
      api.registerService({
        id: "openclaw-exa",
        start: () => api.logger.info("exa: idle (no API key)"),
        stop:  () => {},
      });
      return;
    }

    const defaultNumResults = resolveNumResults(cfg);
    const defaultSearchType = resolveSearchType(cfg);
    const defaultTimeout    = resolveTimeout(cfg);

    const headers = {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    };

    api.logger.info(
      `exa: initialized (type=${defaultSearchType}, numResults=${defaultNumResults}, timeout=${defaultTimeout}s)`,
    );

    // -----------------------------------------------------------------------
    // exa_search
    // -----------------------------------------------------------------------
    api.registerTool(
      {
        name:        "exa_search",
        label:       "Exa Search",
        description: "Search the web using Exa's neural or keyword search. Returns titles, URLs, " +
                     "scores, and optionally full text, highlights, or AI summaries. " +
                     "Best for semantic/concept-based queries, finding companies similar to X, " +
                     "research papers, and news.",
        parameters: ExaSearchSchema,

        async execute(_id: string, params: Record<string, unknown>) {
          const query = typeof params.query === "string" ? params.query.trim() : "";
          if (!query) {
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "missing_query", message: "query is required." }) }],
              details: {},
            };
          }

          const numResults = typeof params.num_results === "number"
            ? Math.max(1, Math.min(MAX_NUM_RESULTS, Math.floor(params.num_results)))
            : defaultNumResults;

          const type = typeof params.type === "string" &&
            ["neural", "keyword", "auto"].includes(params.type)
            ? params.type : defaultSearchType;

          const body: Record<string, unknown> = { query, numResults, type };

          if (typeof params.use_autoprompt === "boolean") body.useAutoprompt = params.use_autoprompt;
          if (typeof params.category === "string" && params.category.trim()) body.category = params.category.trim();
          if (typeof params.start_published_date === "string") body.startPublishedDate = params.start_published_date;
          if (typeof params.end_published_date   === "string") body.endPublishedDate   = params.end_published_date;
          if (Array.isArray(params.include_domains) && params.include_domains.length > 0)
            body.includeDomains = params.include_domains;
          if (Array.isArray(params.exclude_domains) && params.exclude_domains.length > 0)
            body.excludeDomains = params.exclude_domains;

          const contents = buildContentsParam(
            params.include_text as boolean | number | undefined,
            params.include_highlights as boolean | undefined,
            params.include_summary as boolean | string | undefined,
          );
          if (contents) body.contents = contents;

          const start = Date.now();
          try {
            const ctrl  = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), defaultTimeout * 1000);
            const res   = await fetch(EXA_SEARCH_ENDPOINT, {
              method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal,
            });
            clearTimeout(timer);

            if (!res.ok) {
              const detail = await res.text().catch(() => "");
              api.logger.warn(`exa search: API error ${res.status}: ${detail}`);
              return {
                content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_api_error", status: res.status, message: detail || res.statusText }, null, 2) }],
                details: {},
              };
            }

            const data    = await res.json() as ExaSearchResponse;
            const tookMs  = Date.now() - start;
            const results = formatResults(data.results ?? []);

            const payload = {
              query,
              provider:           "exa",
              resolvedSearchType: data.resolvedSearchType ?? type,
              count:              results.length,
              tookMs,
              results,
            };

            api.logger.info(`exa search: "${query}" → ${results.length} results in ${tookMs}ms`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
              details: {},
            };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            api.logger.warn(`exa search: error: ${msg}`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_fetch_error", message: msg }, null, 2) }],
              details: {},
            };
          }
        },
      },
      { source: "openclaw-exa" },
    );

    // -----------------------------------------------------------------------
    // exa_find_similar
    // -----------------------------------------------------------------------
    api.registerTool(
      {
        name:        "exa_find_similar",
        label:       "Exa Find Similar",
        description: "Find web pages similar to a given URL using Exa's neural similarity search. " +
                     "Useful for discovering competitors, related articles, or content like a reference page.",
        parameters: ExaFindSimilarSchema,

        async execute(_id: string, params: Record<string, unknown>) {
          const url = typeof params.url === "string" ? params.url.trim() : "";
          if (!url) {
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "missing_url", message: "url is required." }) }],
              details: {},
            };
          }

          const numResults = typeof params.num_results === "number"
            ? Math.max(1, Math.min(MAX_NUM_RESULTS, Math.floor(params.num_results)))
            : defaultNumResults;

          const body: Record<string, unknown> = { url, numResults };

          body.excludeSourceDomain = params.exclude_source_domain !== false; // default true
          if (typeof params.category === "string" && params.category.trim()) body.category = params.category.trim();
          if (typeof params.start_published_date === "string") body.startPublishedDate = params.start_published_date;
          if (typeof params.end_published_date   === "string") body.endPublishedDate   = params.end_published_date;
          if (Array.isArray(params.include_domains) && params.include_domains.length > 0)
            body.includeDomains = params.include_domains;
          if (Array.isArray(params.exclude_domains) && params.exclude_domains.length > 0)
            body.excludeDomains = params.exclude_domains;

          const contents = buildContentsParam(
            params.include_text as boolean | number | undefined,
            params.include_highlights as boolean | undefined,
            params.include_summary as boolean | string | undefined,
          );
          if (contents) body.contents = contents;

          const start = Date.now();
          try {
            const ctrl  = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), defaultTimeout * 1000);
            const res   = await fetch(EXA_SIMILAR_ENDPOINT, {
              method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal,
            });
            clearTimeout(timer);

            if (!res.ok) {
              const detail = await res.text().catch(() => "");
              api.logger.warn(`exa find_similar: API error ${res.status}: ${detail}`);
              return {
                content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_api_error", status: res.status, message: detail || res.statusText }, null, 2) }],
                details: {},
              };
            }

            const data    = await res.json() as ExaSearchResponse;
            const tookMs  = Date.now() - start;
            const results = formatResults(data.results ?? []);

            const payload = { url, provider: "exa", count: results.length, tookMs, results };
            api.logger.info(`exa find_similar: "${url}" → ${results.length} results in ${tookMs}ms`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
              details: {},
            };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            api.logger.warn(`exa find_similar: error: ${msg}`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_fetch_error", message: msg }, null, 2) }],
              details: {},
            };
          }
        },
      },
      { source: "openclaw-exa" },
    );

    // -----------------------------------------------------------------------
    // exa_get_contents
    // -----------------------------------------------------------------------
    api.registerTool(
      {
        name:        "exa_get_contents",
        label:       "Exa Get Contents",
        description: "Fetch full cleaned content from one or more URLs using Exa. " +
                     "Returns text, highlights, and/or AI summaries. " +
                     "Use when you need the full content of known pages.",
        parameters: ExaGetContentsSchema,

        async execute(_id: string, params: Record<string, unknown>) {
          const urls = Array.isArray(params.urls)
            ? (params.urls as string[]).filter((u) => typeof u === "string" && u.trim())
            : [];
          if (urls.length === 0) {
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "missing_urls", message: "At least one URL is required." }) }],
              details: {},
            };
          }

          // Default: include text if nothing specified
          const includeText = params.include_text !== undefined ? params.include_text : true;
          const contents = buildContentsParam(
            includeText as boolean | number,
            params.include_highlights as boolean | undefined,
            params.include_summary as boolean | string | undefined,
          ) ?? { text: true };

          const body: Record<string, unknown> = { ids: urls, ...contents };

          const start = Date.now();
          try {
            const ctrl  = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), defaultTimeout * 1000);
            const res   = await fetch(EXA_CONTENTS_ENDPOINT, {
              method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal,
            });
            clearTimeout(timer);

            if (!res.ok) {
              const detail = await res.text().catch(() => "");
              api.logger.warn(`exa get_contents: API error ${res.status}: ${detail}`);
              return {
                content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_api_error", status: res.status, message: detail || res.statusText }, null, 2) }],
                details: {},
              };
            }

            const data    = await res.json() as ExaSearchResponse;
            const tookMs  = Date.now() - start;
            const results = formatResults(data.results ?? []);

            const payload = { provider: "exa", count: results.length, tookMs, results };
            api.logger.info(`exa get_contents: ${urls.length} URL(s) in ${tookMs}ms`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
              details: {},
            };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            api.logger.warn(`exa get_contents: error: ${msg}`);
            return {
              content: [{ type: "text" as const, text: JSON.stringify({ error: "exa_fetch_error", message: msg }, null, 2) }],
              details: {},
            };
          }
        },
      },
      { source: "openclaw-exa" },
    );

    api.registerService({
      id:    "openclaw-exa",
      start: () => api.logger.info("exa: service started"),
      stop:  () => api.logger.info("exa: service stopped"),
    });
  },
};

export default exaPlugin;
