-- Minimal provider module for testing the Lua pipeline without any real
-- LLM endpoint. It calls httpbin, which echoes the request back, and returns
-- the last user message as the "model output".
return {
  name = "echo-test",
  models = {
    { id = "echo-1", input_per_mtok = 0, output_per_mtok = 0 },
  },

  build_request = function(ctx)
    local last = ctx.messages[#ctx.messages]
    return {
      url = "https://httpbin.org/post",
      method = "POST",
      headers = { ["Content-Type"] = "application/json" },
      body = json_encode({ echo = last and last.content or "" }),
    }
  end,

  parse_response = function(status, body)
    if status ~= 200 then
      return { error = "HTTP " .. status }
    end
    local data = json_decode(body)
    return { text = data.json.echo, input_tokens = 1, output_tokens = 1 }
  end,
}
