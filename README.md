# openclaw-exa

Exa neural search plugin for [OpenClaw](https://openclaw.ai).

Exposes three agent tools powered by [Exa's](https://exa.ai) neural search API:

| Tool | Description |
|---|---|
| `exa_search` | Neural/keyword web search with optional full text, highlights, or AI summaries |
| `exa_find_similar` | Find pages similar to a given URL |
| `exa_get_contents` | Fetch full cleaned content from specific URLs |

## Why Exa?

Exa uses neural embeddings to understand *meaning*, not just keywords. Great for:
- Semantic / concept-based queries
- Finding companies or articles similar to a reference
- Research papers and technical content
- News with date filtering

## Install

### Option A: Manual (local, no npm publish needed)

```bash
# 1. Copy plugin to OpenClaw extensions directory
cp -r . ~/.openclaw/extensions/openclaw-exa

# 2. Enable in config
openclaw config patch '{"plugins":{"entries":{"openclaw-exa":{"enabled":true}}}}'

# 3. Set your API key (get one free at https://exa.ai)
#    Option 1: env var (recommended)
export EXA_API_KEY="your-api-key-here"

#    Option 2: in openclaw.json config
# "openclaw-exa": { "enabled": true, "config": { "apiKey": "your-key" } }

# 4. Restart gateway
openclaw gateway restart
```

### Option B: From npm (if published)

```bash
openclaw plugins install openclaw-exa
```

## Configuration

All config goes in `~/.openclaw/openclaw.json` under `plugins.entries.openclaw-exa.config`:

```json
{
  "plugins": {
    "entries": {
      "openclaw-exa": {
        "enabled": true,
        "config": {
          "apiKey": "your-exa-api-key",
          "numResults": 5,
          "searchType": "auto",
          "timeoutSeconds": 30
        }
      }
    }
  }
}
```

| Option | Default | Description |
|---|---|---|
| `apiKey` | — | Exa API key (or use `EXA_API_KEY` env var) |
| `numResults` | `5` | Default number of results (1–10) |
| `searchType` | `"auto"` | `"neural"`, `"keyword"`, or `"auto"` |
| `timeoutSeconds` | `30` | Request timeout |

> ⚠️ Never commit your API key. Use the `EXA_API_KEY` env var or store it in `openclaw.json` (which is not committed to version control).

## Tools

### `exa_search`

Search the web with neural or keyword search.

```
exa_search(query, num_results?, type?, category?, include_text?, include_highlights?, include_summary?, start_published_date?, end_published_date?, include_domains?, exclude_domains?)
```

**Params:**
- `query` *(required)* — search query
- `num_results` — 1–10 (default: 5)
- `type` — `"neural"` / `"keyword"` / `"auto"`
- `category` — `"news"`, `"tweet"`, `"paper"`, `"github"`, `"pdf"`, `"personalSite"`, etc.
- `include_text` — `true` for full text, or a number for max characters
- `include_highlights` — include relevant sentence highlights
- `include_summary` — `true` for general summary, or a string for a focused summary
- `start_published_date` / `end_published_date` — ISO 8601 date filters
- `include_domains` / `exclude_domains` — domain allow/block list

### `exa_find_similar`

Find pages similar to a reference URL.

```
exa_find_similar(url, num_results?, exclude_source_domain?, category?, include_text?, ...)
```

- `url` *(required)* — reference URL
- `exclude_source_domain` — exclude pages from the same domain (default: `true`)
- Same optional content/filter params as `exa_search`

### `exa_get_contents`

Fetch full cleaned content from specific URLs.

```
exa_get_contents(urls, include_text?, include_highlights?, include_summary?)
```

- `urls` *(required)* — array of URLs
- `include_text` — default `true` (full text)

## Links

- Exa API: [docs.exa.ai](https://docs.exa.ai)
- Get API key: [exa.ai](https://exa.ai)
- OpenClaw: [openclaw.ai](https://openclaw.ai)
- OpenClaw plugin docs: [docs.openclaw.ai/tools/plugin](https://docs.openclaw.ai/tools/plugin)

## License

MIT
