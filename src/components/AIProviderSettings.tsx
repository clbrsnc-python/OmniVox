import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Sparkles, Trash2 } from 'lucide-react';
import { AI_PROVIDERS, type AIProvider } from '../types/aiProviders.ts';
import { saveProviderKey, listConfiguredProviders, removeProviderKey } from '../utils/secureKeyVault.ts';

export default function AIProviderSettings({ onContinue }: { onContinue?: () => void }) {
  const [providers, setProviders] = useState<AIProvider[]>([]);
  const [provider, setProvider] = useState<AIProvider>('gemini');
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function refresh() {
    try { setProviders(await listConfiguredProviders()); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const formKey = String(new FormData(e.currentTarget).get('password') ?? key).trim();
    if (!formKey) { setError('Paste your API key to continue.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/omnivox/verify-provider', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey: formKey }), cache: 'no-store',
      });
      const data = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || 'The API key could not be verified.');
      await saveProviderKey(provider, formKey);
      setProviders(await listConfiguredProviders());
      setKey('');
      onContinue?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect this provider.');
    } finally { setBusy(false); }
  }

  async function remove(p: AIProvider) {
    if (!window.confirm('Remove the ' + AI_PROVIDERS[p].name + ' key from this session?')) return;
    await removeProviderKey(p);
    setProviders(await listConfiguredProviders());
  }

  if (loading) return <section className="rounded-2xl bg-white p-6 text-slate-700">Loading your connections…</section>;

  return (
    <section className="space-y-6 rounded-3xl border border-cyan-200 bg-white p-5 shadow-xl shadow-cyan-950/10 sm:p-7">
      <header className="rounded-2xl bg-gradient-to-r from-[#073B52] via-[#075A73] to-[#087F8C] p-5 text-white sm:p-6">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-200">OmniVox · Provider connection</p>
        <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">Connect your AI</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-cyan-50">Connect Gemini or Groq once. OmniVox automatically chooses a suitable model for transcription, processing, editing and questions.</p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.values(AI_PROVIDERS).map((p) => (
          <button key={p.id} type="button" onClick={() => { setProvider(p.id); setKey(''); setError(''); }}
            aria-pressed={provider === p.id}
            className={`rounded-2xl border-2 p-4 text-left transition ${provider === p.id ? 'border-cyan-600 bg-cyan-50 shadow-md shadow-cyan-900/10' : 'border-slate-200 bg-white hover:border-cyan-300'}`}>
            <div className="flex items-center gap-3">
              <span className={`flex h-12 w-12 items-center justify-center rounded-xl text-xl font-black text-white ${p.id === 'gemini' ? 'bg-gradient-to-br from-blue-600 to-cyan-500' : 'bg-gradient-to-br from-orange-500 to-rose-500'}`}>{p.id === 'gemini' ? '✦' : 'G'}</span>
              <span><b className="block text-lg text-slate-950">{p.name}</b><span className="text-xs font-semibold text-emerald-700">Audio + Text</span></span>
            </div>
            <p className="mt-3 text-sm leading-5 text-slate-600">{p.description}</p>
            {providers.includes(p.id) && <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Connected this session</span>}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-cyan-200 bg-[#F2FBFD] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-extrabold text-slate-950">Connect {AI_PROVIDERS[provider].name}</h3>
          <a href={AI_PROVIDERS[provider].keyHelpUrl} target="_blank" rel="noreferrer" className="rounded-full bg-[#075A73] px-4 py-2 text-xs font-bold text-white hover:bg-[#06465B]">Get API key ↗</a>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-sm font-bold text-slate-800">Paste your API key
            <span className="mt-2 flex gap-2">
              <input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste API key here" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-cyan-600 focus:ring-4 focus:ring-cyan-100" />
              <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide API key' : 'Show API key'} className="rounded-xl border border-slate-300 bg-white px-3 text-slate-700">{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
            </span>
          </label>
          <p className="text-xs leading-5 text-slate-600">Your key stays in page memory only. It is sent securely to the provider for verification and processing, never saved on the OmniVox server. Re-enter or autofill it after refreshing the page.</p>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">{error}</p>}
          <button disabled={busy || !key.trim()} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#087F8C] to-[#1557C0] px-6 py-3 text-sm font-extrabold text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
            <KeyRound className="h-4 w-4" /> {busy ? 'Verifying key…' : 'Verify & enter Studio'}
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Sparkles className="h-4 w-4 text-cyan-700" /> Your connected providers</div>
        {providers.length === 0 ? <p className="mt-2 text-sm text-slate-600">No API key connected yet.</p> : providers.map((p) => (
          <div key={p} className="mt-2 flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
            <span className="text-sm font-bold text-slate-800">{AI_PROVIDERS[p].name} <span className="ml-1 text-xs font-semibold text-emerald-700">Ready</span></span>
            <button type="button" onClick={() => void remove(p)} className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:text-rose-900"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
          </div>
        ))}
      </div>
      <p className="text-xs leading-5 text-slate-500">Model availability, usage limits and billing are controlled by your chosen provider. OmniVox does not charge for provider usage.</p>
    </section>
  );
}
