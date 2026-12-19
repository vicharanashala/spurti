import { useState } from 'react';
import { api } from '../lib/api.js';
import ModuleChecklist from './ModuleChecklist.jsx';

// Course settings tab: rename + toggle which modules are enabled.
export default function ModuleSettings({ courseId, course, onSaved }) {
  const [title, setTitle] = useState(course.title);
  const [modules, setModules] = useState(course.enabledModules ?? []);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/courses/${courseId}`, { method: 'PATCH', body: { title: title.trim(), enabledModules: modules } });
      setMsg('Saved');
      onSaved?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
        <h3 className="font-medium mb-3">Course</h3>
        <label className="text-sm muted flex flex-col gap-1 max-w-md">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg px-3 py-2 text-sm" />
        </label>
      </div>

      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
        <h3 className="font-medium mb-1">Modules</h3>
        <p className="text-xs muted mb-3">Turn modules on or off. Disabling one hides its section; existing SP and data are kept.</p>
        <ModuleChecklist value={modules} onChange={setModules} />
      </div>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className="primary btn-sm">
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        {msg && <span className="text-sm muted">{msg}</span>}
      </div>
    </div>
  );
}
