import { useMemo } from "react";
import { BUILTIN_PROVIDERS } from "../providers";
import type { EndpointConfig, ProviderDef } from "../types";

interface Props {
  title: string;
  hint: string;
  cfg: EndpointConfig;
  customProviders: ProviderDef[];
  onChange(cfg: EndpointConfig): void;
}

export function EndpointCard({ title, hint, cfg, customProviders, onChange }: Props) {
  const providers = useMemo(
    () => [...BUILTIN_PROVIDERS, ...customProviders],
    [customProviders],
  );
  const provider = providers.find((p) => p.id === cfg.providerId) ?? providers[0];
  const knownModel = provider.models.find((m) => m.id === cfg.model);

  const setProvider = (id: string) => {
    const next = providers.find((p) => p.id === id)!;
    const firstModel = next.models[0];
    onChange({
      ...cfg,
      providerId: id,
      model: firstModel?.id ?? "",
      inputPerMTok: firstModel?.inputPerMTok ?? 0,
      outputPerMTok: firstModel?.outputPerMTok ?? 0,
    });
  };

  const setModel = (id: string) => {
    const m = provider.models.find((x) => x.id === id);
    onChange({
      ...cfg,
      model: id,
      inputPerMTok: m?.inputPerMTok ?? cfg.inputPerMTok,
      outputPerMTok: m?.outputPerMTok ?? cfg.outputPerMTok,
    });
  };

  return (
    <section className="card endpoint-card">
      <header className="card-head">
        <h2>{title}</h2>
        <p className="hint">{hint}</p>
      </header>

      <label className="field">
        <span>Provider</span>
        <select value={cfg.providerId} onChange={(e) => setProvider(e.target.value)}>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      {cfg.providerId === "custom" && (
        <label className="field">
          <span>Base URL</span>
          <input
            type="url"
            placeholder="https://my-endpoint.example.com/v1"
            value={cfg.baseUrl}
            onChange={(e) => onChange({ ...cfg, baseUrl: e.target.value })}
          />
        </label>
      )}

      <label className="field">
        <span>Model</span>
        {provider.models.length > 0 ? (
          <div className="model-row">
            <select
              value={knownModel ? cfg.model : "__custom__"}
              onChange={(e) => {
                if (e.target.value !== "__custom__") setModel(e.target.value);
                else onChange({ ...cfg, model: "" });
              }}
            >
              {provider.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label ?? m.id}
                </option>
              ))}
              <option value="__custom__">Other model id...</option>
            </select>
            {!knownModel && (
              <input
                type="text"
                placeholder="model-id"
                value={cfg.model}
                onChange={(e) => onChange({ ...cfg, model: e.target.value })}
              />
            )}
          </div>
        ) : (
          <input
            type="text"
            placeholder="model-id"
            value={cfg.model}
            onChange={(e) => onChange({ ...cfg, model: e.target.value })}
          />
        )}
      </label>

      <label className="field">
        <span>API key</span>
        <input
          type="password"
          autoComplete="off"
          placeholder={provider.keyOptional ? "Optional (local endpoint)" : "Stays in your browser"}
          value={cfg.apiKey}
          onChange={(e) => onChange({ ...cfg, apiKey: e.target.value })}
        />
      </label>

      <div className="price-row">
        <label className="field small">
          <span>$ / 1M input</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={cfg.inputPerMTok}
            onChange={(e) => onChange({ ...cfg, inputPerMTok: Number(e.target.value) })}
          />
        </label>
        <label className="field small">
          <span>$ / 1M output</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={cfg.outputPerMTok}
            onChange={(e) => onChange({ ...cfg, outputPerMTok: Number(e.target.value) })}
          />
        </label>
      </div>
      <p className="micro">Prices are editable defaults (July 2026 snapshot). Verify with your provider.</p>
    </section>
  );
}
