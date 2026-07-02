import type { TestCase } from "../types";

interface Props {
  systemPrompt: string;
  cases: TestCase[];
  onSystemChange(v: string): void;
  onCasesChange(cases: TestCase[]): void;
}

export function PromptsPanel({ systemPrompt, cases, onSystemChange, onCasesChange }: Props) {
  const addCase = () =>
    onCasesChange([...cases, { id: crypto.randomUUID(), user: "" }]);

  const removeCase = (id: string) =>
    onCasesChange(cases.length > 1 ? cases.filter((c) => c.id !== id) : cases);

  const updateCase = (id: string, user: string) =>
    onCasesChange(cases.map((c) => (c.id === id ? { ...c, user } : c)));

  return (
    <section className="card prompts-card">
      <header className="card-head">
        <h2>Prompts</h2>
        <p className="hint">
          The system prompt you want to migrate, plus test prompts that exercise it. More test
          prompts give the similarity check more signal.
        </p>
      </header>

      <label className="field">
        <span>System prompt</span>
        <textarea
          rows={8}
          placeholder="You are a customer support agent for Acme Corp. Always..."
          value={systemPrompt}
          onChange={(e) => onSystemChange(e.target.value)}
        />
      </label>

      <div className="cases">
        {cases.map((c, i) => (
          <div className="case-row" key={c.id}>
            <label className="field grow">
              <span>User prompt {i + 1}</span>
              <textarea
                rows={3}
                placeholder="A realistic user message this prompt should handle..."
                value={c.user}
                onChange={(e) => updateCase(c.id, e.target.value)}
              />
            </label>
            <button
              type="button"
              className="icon-btn"
              title="Remove test prompt"
              aria-label={`Remove user prompt ${i + 1}`}
              onClick={() => removeCase(c.id)}
              disabled={cases.length === 1}
            >
              &times;
            </button>
          </div>
        ))}
      </div>

      <button type="button" className="ghost-btn" onClick={addCase}>
        + Add test prompt
      </button>
    </section>
  );
}
