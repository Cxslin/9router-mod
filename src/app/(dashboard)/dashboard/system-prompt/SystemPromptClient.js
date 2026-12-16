"use client";

import { useEffect, useRef, useState } from "react";
import { Card, Button, Input, Select, Toggle, ConfirmModal, ModelSelectModal } from "@/shared/components";

const EMPTY_PRESET = { name: "", system: "", pairs: [], models: [], strategy: "fallback", alias: "", enabled: true };
const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback - try the next model when one fails" },
  { value: "round-robin", label: "Round Robin - rotate between models" },
];
const STRATEGY_CHOICES = [
  { value: "fallback", label: "Fallback" },
  { value: "round-robin", label: "Round Robin" },
];
const PROMPT_FIELD = "w-full rounded-lg border border-border bg-transparent p-2.5 text-sm focus:border-primary focus:outline-none";

// Presets saved before multi-model support carry a single `model` string.
const presetModels = (p) => Array.isArray(p?.models) && p.models.length ? p.models : p?.model ? [p.model] : [];
const aliasText = (s) => String(s || "").trim().replace(/^sp\//i, "");
const aliasValue = (p) => p?.alias ? `sp/${aliasText(p.alias)}` : "";

function pairsFromMessages(messages) {
  const system = messages
    .filter(m => m?.role === "system" && typeof m.content === "string")
    .map(m => m.content)
    .join("\n\n");
  const turns = messages.filter(m => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string");
  const pairs = [];
  for (let i = 0; i + 1 < turns.length; i++) {
    if (turns[i].role === "user" && turns[i + 1].role === "assistant") {
      pairs.push({ user: turns[i].content, assistant: turns[i + 1].content });
      i++;
    }
  }
  return { system, pairs };
}

// Accepts a preset ({name, system, pairs, models, strategy, alias}), a chat log
// ({messages}) or the {active, presets} export shape (handled by the caller).
function normalizeImportedPreset(item) {
  if (!item || typeof item !== "object") return null;
  let system = typeof item.system === "string" ? item.system
    : typeof item.prompt === "string" ? item.prompt : "";
  let pairs = Array.isArray(item.pairs) ? item.pairs : [];
  if (Array.isArray(item.messages)) ({ system, pairs } = pairsFromMessages(item.messages));
  pairs = pairs
    .filter(pair => typeof pair?.user === "string" && pair.user.trim() && typeof pair?.assistant === "string" && pair.assistant.trim())
    .map(pair => ({ user: pair.user, assistant: pair.assistant }));
  if (!system.trim() && pairs.length === 0) return null;
  const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : "Imported preset";
  const models = presetModels(item).filter(m => typeof m === "string" && m.trim());
  const strategy = item.strategy === "round-robin" ? "round-robin" : "fallback";
  const alias = aliasText(item.alias);
  return { name, system, pairs, models, strategy, alias, enabled: item.enabled !== false };
}

function CustomPromptPresets({ settings, onChange }) {
  const { enabled, presets = [], active = "" } = settings;
  const [expanded, setExpanded] = useState(null); // preset name or "__new__"
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [rowPickerOpen, setRowPickerOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const [testing, setTesting] = useState({});
  const [testResults, setTestResults] = useState({});
  const fileInputRef = useRef(null);

  const persist = async (patch) => {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save preset");
      onChange({
        enabled: !!data.customPromptEnabled,
        active: data.customPromptConfig?.active || "",
        presets: data.customPromptConfig?.presets || [],
      });
      return true;
    } catch (err) {
      setError(err.message || "Could not save preset");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const modelValue = (item) => item?.value || item?.name || item;

  const openNew = () => {
    setError("");
    setExpanded("__new__");
    setDraft({ originalName: "", ...EMPTY_PRESET });
  };
  const toggleOpen = (preset) => {
    setError("");
    if (expanded === preset.name) {
      setExpanded(null);
      setDraft(null);
      return;
    }
    setExpanded(preset.name);
    setDraft({
      originalName: preset.name,
      name: preset.name,
      system: typeof preset.system === "string" ? preset.system : "",
      pairs: Array.isArray(preset.pairs) ? preset.pairs : [],
      models: presetModels(preset),
      strategy: preset.strategy === "round-robin" ? "round-robin" : "fallback",
      alias: aliasText(preset.alias),
      enabled: preset.enabled !== false,
    });
  };

  const saveDraft = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    const name = draft.name.trim();
    const presetModelList = (draft.models || []).map(m => m.trim()).filter(Boolean);
    const alias = aliasText(draft.alias);
    // Strategy for an existing preset is owned by the row header select, not this draft.
    const currentStrategy = draft.originalName
      ? presets.find(p => p.name === draft.originalName)?.strategy
      : draft.strategy;
    const strategy = currentStrategy === "round-robin" ? "round-robin" : "fallback";
    if (!name) return setError("Enter a preset name");
    if (presets.some(p => p.name !== draft.originalName && p.name.toLowerCase() === name.toLowerCase())) {
      return setError("Preset names must be unique");
    }
    if (alias && presets.some(p => p.name !== draft.originalName && aliasText(p.alias).toLowerCase() === alias.toLowerCase())) {
      return setError("Custom model names must be unique");
    }
    if (alias && presetModelList.length === 0) {
      return setError("Pick at least one model before naming the preset");
    }
    if (draft.pairs.some(pair => !pair.user.trim() || !pair.assistant.trim())) {
      return setError("Complete both messages in each pair");
    }
    const preset = { name, system: draft.system, pairs: draft.pairs, models: presetModelList, strategy, alias, enabled: draft.enabled !== false };
    const list = draft.originalName
      ? presets.map(p => p.name === draft.originalName ? preset : p)
      : [...presets, preset];
    const ok = await persist({
      customPromptConfig: {
        active: draft.originalName ? (active === draft.originalName ? name : active) : name,
        presets: list,
      },
    });
    if (ok) {
      setExpanded(null);
      setDraft(null);
    }
  };

  const togglePreset = (preset, value) => {
    persist({
      customPromptConfig: {
        active,
        presets: presets.map(p => p.name === preset.name ? { ...p, enabled: value } : p),
      },
    });
  };

  const setStrategy = (preset, value) => {
    const strategy = value === "round-robin" ? "round-robin" : "fallback";
    if (draft?.originalName === preset.name) setDraft(d => ({ ...d, strategy }));
    persist({
      customPromptConfig: {
        active,
        presets: presets.map(p => p.name === preset.name ? { ...p, strategy } : p),
      },
    });
  };

  const activate = (name) => {
    persist({ customPromptConfig: { active: name, presets } });
  };

  const copyAlias = async (preset) => {
    const text = aliasValue(preset);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(preset.name);
    setTimeout(() => setCopied(c => c === preset.name ? "" : c), 1500);
  };

  const testPreset = async (preset) => {
    if (testing[preset.name]) return;
    // The alias is the callable name; fall back to the first bound model so an
    // unnamed preset can still be tested through its prompt.
    const target = aliasValue(preset) || presetModels(preset)[0];
    if (!target) return setError("Bind a model before testing the preset");
    setTesting(t => ({ ...t, [preset.name]: true }));
    setTestResults(r => ({ ...r, [preset.name]: null }));
    try {
      const response = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: target }),
      });
      const data = await response.json();
      setTestResults(r => ({
        ...r,
        [preset.name]: data.ok ? { ok: true, latencyMs: data.latencyMs } : { ok: false, error: data.error || "Model not reachable" },
      }));
    } catch (err) {
      setTestResults(r => ({ ...r, [preset.name]: { ok: false, error: err.message || "Network error" } }));
    } finally {
      setTesting(t => {
        const next = { ...t };
        delete next[preset.name];
        return next;
      });
    }
  };

  const editDraft = (changes) => {
    setError("");
    setDraft(d => ({ ...d, ...changes }));
  };
  const movePair = (index, offset) => {
    const pairs = [...draft.pairs];
    const target = index + offset;
    [pairs[index], pairs[target]] = [pairs[target], pairs[index]];
    editDraft({ pairs });
  };

  const importFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || saving) return;
    if (file.size > 1024 * 1024) return setError("File is larger than 1 MB");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        const isJson = /\.json$/i.test(file.name) || file.type === "application/json";
        let imported;
        let desiredActive = "";
        if (isJson) {
          const parsed = JSON.parse(text);
          const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.presets) ? parsed.presets : [parsed];
          if (!Array.isArray(parsed) && typeof parsed?.active === "string") desiredActive = parsed.active;
          imported = list.map(normalizeImportedPreset).filter(Boolean);
        } else {
          const preset = normalizeImportedPreset({ name: file.name.replace(/\.[^.]+$/, ""), system: text });
          imported = preset ? [preset] : [];
        }
        if (imported.length === 0) return setError("No usable preset found in the file");
        const next = [...presets];
        for (const preset of imported) {
          let name = preset.name;
          for (let n = 2; next.some(p => p.name.toLowerCase() === name.toLowerCase()); n++) name = `${preset.name} (${n})`;
          next.push({ ...preset, name });
        }
        const nextActive = next.some(p => p.name === desiredActive) ? desiredActive : (active || next[0].name);
        persist({ customPromptConfig: { active: nextActive, presets: next } });
      } catch (err) {
        setError(`Could not import file: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const editor = draft;
  const editingName = expanded;

  const renderEditor = () => {
    if (!editor) return null;
    return (
      <form onSubmit={saveDraft} className="mt-3 space-y-3 border-t border-border pt-3">
        <fieldset className="space-y-3 min-w-0" disabled={saving}>
          <Input label="Preset name" value={editor.name} required onChange={e => editDraft({ name: e.target.value })} />
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Models</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(editor.models || []).length === 0 ? (
                <span className="text-sm text-text-muted">No model yet</span>
              ) : (
                (editor.models || []).map((m) => (
                  <span key={m} className="inline-flex max-w-full items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs">
                    <span className="truncate">{m}</span>
                    <button type="button" aria-label={`Remove ${m}`}
                      className="text-text-muted hover:text-text-main"
                      onClick={() => editDraft({ models: editor.models.filter(x => x !== m) })}>
                      <span className="material-symbols-outlined" style={{ fontSize: "14px" }}>close</span>
                    </button>
                  </span>
                ))
              )}
              <Button size="sm" variant="secondary" icon="add" disabled={saving}
                onClick={() => setRowPickerOpen(true)}>Add model</Button>
            </div>
          </div>
          {!editor.originalName && (editor.models || []).length > 0 && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Strategy</span>
              <Select value={editor.strategy || "fallback"} options={STRATEGY_OPTIONS}
                onChange={e => editDraft({ strategy: e.target.value })} />
            </label>
          )}
          <Input label="Custom model name (optional)" value={editor.alias || ""}
            placeholder="e.g. deepseek-v4.1-flash-uncensored"
            onChange={e => editDraft({ alias: e.target.value })} />
          <p className="text-xs text-text-muted">
            Called as <code>sp/{aliasText(editor.alias) || "<name>"}</code> to reach this preset&apos;s models with its prompt.
          </p>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">System prompt (optional)</span>
            <textarea rows={3} className={PROMPT_FIELD} value={editor.system}
              placeholder="e.g. Prefer editing existing files over creating new ones."
              onChange={e => editDraft({ system: e.target.value })} />
          </label>
          {editor.pairs.map((pair, index) => (
            <fieldset key={index} className="min-w-0 rounded-lg border border-border px-3 pb-2">
              <div className="flex items-center justify-between py-1.5">
                <span className="text-xs font-medium text-text-muted"><span>Pair</span> {index + 1}</span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="xs" icon="arrow_upward" aria-label="Move up" title="Move up"
                    disabled={index === 0} onClick={() => movePair(index, -1)} />
                  <Button variant="ghost" size="xs" icon="arrow_downward" aria-label="Move down" title="Move down"
                    disabled={index === editor.pairs.length - 1} onClick={() => movePair(index, 1)} />
                  <Button variant="ghost" size="xs" icon="close" aria-label="Remove pair" title="Remove pair"
                    onClick={() => editDraft({ pairs: editor.pairs.filter((_, i) => i !== index) })} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[["user", "User"], ["assistant", "Assistant"]].map(([field, label]) => (
                  <label key={field} className="space-y-1 text-sm font-medium">
                    <span>{label}</span>
                    <textarea className={`${PROMPT_FIELD} font-normal`} rows={3} value={pair[field]} required
                      onChange={e => editDraft({ pairs: editor.pairs.map((p, i) => i === index ? { ...p, [field]: e.target.value } : p) })} />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Button size="sm" variant="secondary" icon="add"
            onClick={() => editDraft({ pairs: [...editor.pairs, { user: "", assistant: "" }] })}>Add pair</Button>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error && <p role="alert" className="w-full text-sm text-red-500">{error}</p>}
          <Button size="sm" variant="ghost" type="button" disabled={saving}
            onClick={() => { setExpanded(null); setDraft(null); setError(""); }}>Cancel</Button>
          <Button type="submit" size="sm" loading={saving}>
            {editor.originalName ? "Save" : "Save and activate"}
          </Button>
        </div>
      </form>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Custom prompt presets</p>
            <p className="text-sm text-text-muted">Each preset binds models and can be called by a custom model name. Enabled presets apply to their models.</p>
          </div>
          <Toggle checked={enabled} disabled={saving} onChange={value => persist({ customPromptEnabled: value })} />
        </div>
        {enabled && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="shrink-0 text-sm text-text-muted">Active preset</span>
            <Select
              data-i18n-skip="true"
              className="min-w-0 flex-1 sm:max-w-xs"
              selectClassName="truncate"
              value={active}
              options={presets.map(p => ({ value: p.name, label: p.name }))}
              disabled={saving || presets.length === 0}
              onChange={e => activate(e.target.value)}
            />
            <Button size="sm" variant="secondary" icon="upload_file" disabled={saving}
              onClick={() => fileInputRef.current?.click()}>Import</Button>
            <input ref={fileInputRef} type="file" accept=".json,.txt,application/json,text/plain"
              className="hidden" onChange={importFile} />
            <Button size="sm" icon="add" disabled={saving} onClick={openNew}>New preset</Button>
          </div>
        )}
      </Card>

      {enabled && (
        <>
          {presets.length === 0 && editingName !== "__new__" && (
            <Card>
              <div className="text-center py-10">
                <p className="text-text-main font-medium mb-1">No presets yet</p>
                <p className="text-sm text-text-muted mb-4">Create a preset with a system prompt and models</p>
                <Button icon="add" onClick={openNew}>Create preset</Button>
              </div>
            </Card>
          )}

          {presets.map((preset) => {
            const isOpen = editingName === preset.name;
            const bound = presetModels(preset);
            return (
              <Card key={preset.name} padding="sm" className={preset.enabled === false ? "opacity-50" : ""}>
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Toggle checked={preset.enabled !== false} disabled={saving}
                      onChange={value => togglePreset(preset, value)} />
                    <div className="size-8 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                      <span className="material-symbols-outlined text-primary text-[18px]">edit_note</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <code className="truncate font-mono text-sm font-medium">{preset.name}</code>
                        {preset.name === active && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">Active</span>
                        )}
                      </div>
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                        {aliasValue(preset) && (
                          <code className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary"
                            title="Custom model name (alias)">
                            <span className="font-sans text-[9px] uppercase tracking-wide opacity-70">alias</span>
                            {aliasValue(preset)}
                          </code>
                        )}
                        {bound.length === 0 ? (
                          <span className="text-xs text-text-muted italic">No models</span>
                        ) : (
                          bound.slice(0, 3).map((model) => (
                            <code key={model} className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs text-text-muted dark:bg-white/5">{model}</code>
                          ))
                        )}
                        {bound.length > 3 && (
                          <span className="text-[10px] text-text-muted">+{bound.length - 3} more</span>
                        )}
                      </div>
                      {testResults[preset.name] && (
                        <p className={`mt-1 break-all text-[10px] ${testResults[preset.name].ok ? "text-green-500" : "text-red-500"}`}>
                          {testResults[preset.name].ok
                            ? `OK${testResults[preset.name].latencyMs ? ` · ${testResults[preset.name].latencyMs} ms` : ""}`
                            : testResults[preset.name].error}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <Select
                      className="w-[130px]"
                      selectClassName="text-xs"
                      value={preset.strategy || "fallback"}
                      options={STRATEGY_CHOICES}
                      disabled={saving}
                      onChange={e => setStrategy(preset, e.target.value)}
                    />
                    <div className="relative shrink-0 group/btn">
                      <button type="button" aria-label={`Test ${aliasValue(preset) || preset.name}`}
                        onClick={() => testPreset(preset)} disabled={!!testing[preset.name]}
                        className="rounded p-0.5 text-text-muted hover:bg-sidebar hover:text-primary">
                        <span className="material-symbols-outlined text-base"
                          style={testing[preset.name] ? { animation: "spin 1s linear infinite" } : undefined}>
                          {testing[preset.name] ? "progress_activity"
                            : testResults[preset.name]?.ok === true ? "check_circle"
                            : testResults[preset.name]?.ok === false ? "cancel" : "science"}
                        </span>
                      </button>
                      <span className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-text-muted opacity-0 transition-opacity group-hover/btn:opacity-100">
                        {testing[preset.name] ? "Testing..." : "Test"}
                      </span>
                    </div>
                    <div className="relative shrink-0 group/btn">
                      <button type="button" aria-label={`Copy ${aliasValue(preset)}`}
                        onClick={() => copyAlias(preset)} disabled={!aliasValue(preset)}
                        className="rounded p-0.5 text-text-muted hover:bg-sidebar hover:text-primary disabled:opacity-40">
                        <span className="material-symbols-outlined text-base">
                          {copied === preset.name ? "check" : "content_copy"}
                        </span>
                      </button>
                      <span className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-text-muted opacity-0 transition-opacity group-hover/btn:opacity-100">
                        {copied === preset.name ? "Copied!" : "Copy"}
                      </span>
                    </div>
                    {preset.name !== active && (
                      <Button size="sm" variant="ghost" icon="check_circle" disabled={saving}
                        onClick={() => activate(preset.name)}>Use</Button>
                    )}
                    <Button size="sm" variant="secondary" icon={isOpen ? "expand_less" : "expand_more"}
                      onClick={() => toggleOpen(preset)}>{isOpen ? "Minimize" : "Open"}</Button>
                    <Button size="sm" variant="ghost" icon="delete" aria-label="Delete preset" title="Delete preset"
                      disabled={saving} onClick={() => setConfirmDelete(preset.name)} />
                  </div>
                </div>
                {isOpen && renderEditor()}
              </Card>
            );
          })}

          {editingName === "__new__" && (
            <Card padding="sm">
              <div className="flex items-center gap-3">
                <div className="size-8 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                  <span className="material-symbols-outlined text-primary text-[18px]">add</span>
                </div>
                <p className="font-medium">New preset</p>
              </div>
              {renderEditor()}
            </Card>
          )}
        </>
      )}

      {rowPickerOpen && editor && (
        <ModelSelectModal
          isOpen
          onClose={() => setRowPickerOpen(false)}
          onSelect={(item) => editDraft({ models: [...new Set([...(editor.models || []), modelValue(item)])] })}
          onDeselect={(item) => editDraft({ models: (editor.models || []).filter(m => m !== modelValue(item)) })}
          onSelectBatch={(items) => editDraft({ models: [...new Set([...(editor.models || []), ...items.map(modelValue)])] })}
          onDeselectBatch={(items) => {
            const drop = new Set(items.map(modelValue));
            editDraft({ models: (editor.models || []).filter(m => !drop.has(m)) });
          }}
          addedModelValues={editor.models || []}
          title="Bind preset models"
          closeOnSelect={false}
        />
      )}
      {confirmDelete && (
        <ConfirmModal isOpen title="Delete preset" confirmText="Delete" loading={saving}
          message={`Delete preset "${confirmDelete}" and all its message pairs?`}
          onClose={() => { if (!saving) setConfirmDelete(null); }}
          onConfirm={async () => {
            const remaining = presets.filter(p => p.name !== confirmDelete);
            const ok = await persist({ customPromptConfig: { active: remaining[0]?.name || "", presets: remaining } });
            if (ok) setConfirmDelete(null);
          }} />
      )}
      {!draft && error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </div>
  );
}

export default function SystemPromptClient() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch("/api/settings");
        if (!response.ok) throw new Error(`Failed to load settings: ${response.status}`);
        const data = await response.json();
        setSettings({ enabled: !!data.customPromptEnabled, ...data.customPromptConfig });
      } catch (err) {
        setError(err.message || "Could not load settings");
      }
    })();
  }, []);

  if (error) return <Card><p role="alert" className="text-sm text-red-500">{error}</p></Card>;
  if (!settings) return <Card><p className="text-sm text-text-muted">Loading...</p></Card>;
  return <CustomPromptPresets settings={settings} onChange={setSettings} />;
}
