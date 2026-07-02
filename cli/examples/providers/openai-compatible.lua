-- Example Prompt2Prompt provider module: any OpenAI-compatible endpoint with
-- custom auth headers. Copy this file into your providers directory
-- (default: ~/.config/prompt2prompt/providers/ on Linux,
--  ~/Library/Application Support/prompt2prompt/providers/ on macOS,
--  %APPDATA%\prompt2prompt\providers\ on Windows)
-- or pass --providers-dir to `prompt2prompt serve`.
--
-- Available globals:
--   json_encode(table) -> string
--   json_decode(string) -> table
--   getenv(name) -> string or nil
--
-- ctx fields passed to build_request:
--   ctx.model        model id chosen in the UI
--   ctx.system       system prompt
--   ctx.messages     array of { role = "user"|"assistant", content = "..." }
--   ctx.max_tokens   number
--   ctx.temperature  number or nil
--   ctx.api_key      key typed into the UI, or nil

local BASE_URL = getenv("MY_LLM_BASE_URL") or "https://llm.internal.example.com/v1"

return {
  name = "internal-llm",

  -- Advertised to the UI model picker; prices power the cost comparison.
  models = {
    { id = "internal-chat-large", input_per_mtok = 0.40, output_per_mtok = 1.20 },
    { id = "internal-chat-small", input_per_mtok = 0.05, output_per_mtok = 0.20 },
  },

  build_request = function(ctx)
    local messages = { { role = "system", content = ctx.system } }
    for _, m in ipairs(ctx.messages) do
      table.insert(messages, { role = m.role, content = m.content })
    end

    return {
      url = BASE_URL .. "/chat/completions",
      method = "POST",
      headers = {
        ["Content-Type"] = "application/json",
        -- Custom auth: anything you can compute in Lua works here.
        ["Authorization"] = "Bearer " .. (ctx.api_key or getenv("MY_LLM_API_KEY") or ""),
        ["X-Team"] = "prompt-migration",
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
