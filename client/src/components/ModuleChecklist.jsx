import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Reusable module picker (used in create-course + course settings). `value` is an array of
// module keys; `onChange` gets the next array. "Coming soon" modules are shown in the
// bucket (so the full catalog is visible) but are not selectable.
export default function ModuleChecklist({ value, onChange }) {
  const [catalog, setCatalog] = useState([]);
  useEffect(() => {
    api('/modules').then((d) => setCatalog(d.modules)).catch(() => setCatalog([]));
  }, []);

  const toggle = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);

  return (
    <div className="grid sm:grid-cols-2 gap-2">
      {catalog.map((m) => {
        const on = value.includes(m.key);
        const comingSoon = m.status === 'coming-soon';
        return (
          <label
            key={m.key}
            className={`flex items-start gap-2 rounded-lg border p-3 transition ${
              comingSoon
                ? 'opacity-60 cursor-not-allowed border-dashed border-slate-300 dark:border-slate-700'
                : on
                  ? 'cursor-pointer border-violet-400 bg-violet-50 dark:bg-violet-500/10'
                  : 'cursor-pointer border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <input type="checkbox" checked={on} disabled={comingSoon} onChange={() => toggle(m.key)} className="mt-1" />
            <span className="min-w-0">
              <span className="font-medium text-sm">
                {m.emoji} {m.name}
                <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded-full align-middle ${
                  comingSoon
                    ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                }`}>
                  {comingSoon ? 'coming soon' : m.category}
                </span>
                {m.needsConnector && !comingSoon && (
                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 align-middle">
                    needs connector
                  </span>
                )}
              </span>
              <span className="block text-xs text-slate-400">{m.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
