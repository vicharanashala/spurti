import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Reusable module picker (used in create-course + course settings). `value` is an array of
// module keys; `onChange` gets the next array.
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
        return (
          <label
            key={m.key}
            className={`flex items-start gap-2 rounded-lg border p-3 cursor-pointer transition ${
              on
                ? 'border-violet-400 bg-violet-50 dark:bg-violet-500/10'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <input type="checkbox" checked={on} onChange={() => toggle(m.key)} className="mt-1" />
            <span className="min-w-0">
              <span className="font-medium text-sm">{m.emoji} {m.name}</span>
              <span className="block text-xs text-slate-400">{m.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
