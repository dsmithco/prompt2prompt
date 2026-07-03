# Prompt2Prompt

Move a prompt from one LLM provider or model to another without losing quality, and see what the switch does to your bill.

**Live app: [prompt2prompt.com](https://prompt2prompt.com)** (runs entirely in your browser)

## What it does

You give it:

1. A source provider and model (where your prompt runs today)
2. A system prompt plus N user test prompts
3. A destination provider and model (where you want it to run)
4. A similarity threshold

Prompt2Prompt then:

1. Runs your test prompts on the source model to produce reference outputs
2. Runs the same prompts on the destination model
3. Scores each output against its reference. Two scoring methods: sentence embeddings (all-MiniLM-L6-v2, a BERT-family sentence transformer running in your browser via Transformers.js, with a lexical fallback), or LLM as judge, where the source or destination model grades each output pair 0 to 100 and names the concrete gaps
4. If the mean score is below your threshold, asks the destination model to rewrite the system prompt to close the gaps (the judge's per-case notes are included as guidance), then re-runs
5. Repeats until the threshold is met or max iterations is reached
6. Shows the cost of 1,000 requests on the source vs. the destination, computed from the actual token usage of the run

The result is a migrated system prompt tuned for the destination model, with evidence that it behaves like the original.

## Privacy

The web app has no backend. Your prompts, outputs, and API keys stay in your browser: keys are kept in localStorage and API calls go directly from your browser to the providers you configure. Reloading the page does not lose your work. The only third parties contacted are the LLM providers you pick, the Hugging Face CDN (for the similarity model, cached after first download), and Google Fonts.

## Supported providers

Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, and any OpenAI-compatible endpoint via the Custom provider. Model lists and prices are editable in the UI, so new models and price changes never block you.

## Local binary

Prefer not to run in a browser, or need custom endpoints with custom auth? The `prompt2prompt` binary serves the same UI locally and proxies all provider calls through your machine.

```sh
prompt2prompt serve            # starts http://127.0.0.1:8787 and opens your browser
prompt2prompt serve --port 9000 --no-open
prompt2prompt providers        # list built-in and Lua providers
```

API keys can be entered in the UI or picked up from environment variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`).

Prebuilt binaries for Linux (x86_64 and aarch64, glibc and musl), macOS (Intel and Apple Silicon), and Windows are on the [releases page](https://github.com/dsmithco/prompt2prompt/releases).

### Custom endpoints with Lua

The binary loads provider modules from Lua files, so you can talk to any internal or unusual endpoint, including ones with custom auth schemes. Drop `.lua` files into:

- Linux: `~/.config/prompt2prompt/providers/`
- macOS: `~/Library/Application Support/prompt2prompt/providers/`
- Windows: `%APPDATA%\prompt2prompt\providers\`
- Or a `providers/` folder next to where you run the binary, or `--providers-dir <path>`

A module returns a table with `build_request(ctx)` and `parse_response(status, body)`:

```lua
return {
  name = "internal-llm",
  models = {
    { id = "internal-chat-large", input_per_mtok = 0.40, output_per_mtok = 1.20 },
  },

  build_request = function(ctx)
    local messages = { { role = "system", content = ctx.system } }
    for _, m in ipairs(ctx.messages) do
      table.insert(messages, { role = m.role, content = m.content })
    end
    return {
      url = "https://llm.internal.example.com/v1/chat/completions",
      method = "POST",
      headers = {
        ["Content-Type"] = "application/json",
        ["Authorization"] = "Bearer " .. (ctx.api_key or getenv("MY_LLM_API_KEY") or ""),
      },
      body = json_encode({
        model = ctx.model,
        messages = messages,
        max_tokens = ctx.max_tokens,
        temperature = ctx.temperature,
      }),
    }
  end,

  parse_response = function(status, body)
    if status ~= 200 then
      return { error = "HTTP " .. status .. ": " .. string.sub(body, 1, 300) }
    end
    local data = json_decode(body)
    return {
      text = data.choices[1].message.content,
      input_tokens = data.usage and data.usage.prompt_tokens,
      output_tokens = data.usage and data.usage.completion_tokens,
    }
  end,
}
```

Helpers available inside modules: `json_encode`, `json_decode`, and `getenv`. Modules are re-read on every request, so you can edit them while the server runs. Full examples live in [cli/examples/providers/](cli/examples/providers/).

## Development

```sh
# Web app
cd web
npm install
npm run dev          # http://localhost:5173

# Rust binary (embeds the web build)
cd web && npm run build && cd ..
./scripts/build-web-into-cli.sh
cd cli
cargo run -- serve
```

The Vite dev server proxies `/api` to `127.0.0.1:8787`, so you can run `cargo run -- serve --no-open` alongside `npm run dev` to work on local mode.

## Deployment

- The web app deploys to GitHub Pages on every push to `main` (`.github/workflows/deploy-pages.yml`). The custom domain is set by `web/public/CNAME`; point your DNS at GitHub Pages to use it.
- Tagging `v*` builds and publishes binaries for all supported platforms (`.github/workflows/release.yml`).
- Analytics: the site uses Cloudflare Web Analytics (free, cookie-less) only when the `CF_BEACON_TOKEN` repository variable is set. Create a site token in the Cloudflare dashboard under Web Analytics, then add it as a GitHub Actions variable. Forks and local builds ship with analytics off.

## How scoring works

Every run shows the raw outputs: the source model's reference outputs and each iteration's destination outputs stream into the results view as they arrive, side by side per test case.

- **Embeddings (default):** outputs are embedded with all-MiniLM-L6-v2 through Transformers.js (WASM or WebGPU, fully client-side). Long outputs are chunked and mean-pooled; the score is the cosine similarity of the normalized embeddings, clamped to 0..1. If the model cannot load (offline, blocked CDN), scoring falls back to the lexical measure below.
- **LLM as judge:** the source or destination model (your choice) grades each reference/candidate pair 0 to 100 on factual agreement, completeness, tone, format, and length, and returns a short diagnosis of the gaps. The diagnosis is shown per case and passed to the prompt rewriter, which usually makes iterations converge faster. Adds one judge call per test prompt per iteration; falls back to embeddings if a judge call fails.
- **Lexical:** cosine over word counts blended with character-trigram overlap. No downloads, no extra calls.

The UI tells you which method actually scored the run.

## Cost math

Cost per 1,000 requests = (average input tokens x input price + average output tokens x output price) / 1M x 1000, using token counts reported by each provider during the run (estimated at ~4 chars/token only when a provider omits usage). Default prices are a July 2026 snapshot and fully editable in the UI.

## License

[MIT](LICENSE)
