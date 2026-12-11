import React from 'react';
import { ArrowRight, AudioLines, Languages, ShieldCheck, Sparkles, FileText, MessageCircle } from 'lucide-react';
import { OmniVoxLogo } from './OmniVoxLogo.tsx';

interface WelcomeScreenProps { onConnect: () => void; }

const highlights = [
  { icon: AudioLines, title: 'Turn audio into usable text', body: 'Transcribe recordings and bring spoken content into a clear working format.' },
  { icon: Languages, title: 'Work across languages', body: 'Process Bengali, English and Hindi content with multilingual support.' },
  { icon: FileText, title: 'Refine and organise content', body: 'Synchronise edits, prepare structured notes and keep the original workflow.' },
  { icon: MessageCircle, title: 'Ask grounded questions', body: 'Explore completed transcripts with answers tied to their content.' },
];

export default function WelcomeScreen({ onConnect }: WelcomeScreenProps) {
  return (
    <main className="min-h-screen overflow-hidden bg-[#061D2A] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden="true">
        <div className="absolute -top-40 right-[-8rem] h-[34rem] w-[34rem] rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute bottom-20 left-[-10rem] h-[30rem] w-[30rem] rounded-full bg-blue-600/20 blur-3xl" />
      </div>
      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-7 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-4">
          <OmniVoxLogo variant="compact" />
          <span className="rounded-full border border-cyan-300/25 bg-white/5 px-3 py-1.5 text-xs font-medium tracking-wide text-cyan-100">YOUR AI-POWERED WORKSPACE</span>
        </header>

        <section className="mx-auto w-full max-w-5xl flex-1 py-14 text-center sm:py-20">
          <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">
            <Sparkles className="h-4 w-4" /> Welcome to OmniVox
          </div>
          <h1 className="font-brand text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl lg:text-7xl">
            Every Word <span className="text-cyan-300">into Work.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-3xl text-base leading-8 text-slate-300 sm:text-lg">
            Welcome! Bring your recordings and transcripts to one intelligent workspace. Connect the AI agent you prefer, then choose how you want to work with your content.
          </p>

          <div className="mt-14 grid grid-cols-1 gap-4 text-left sm:grid-cols-2">
            {highlights.map(({ icon: Icon, title, body }) => (
              <article key={title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 shadow-xl shadow-black/10 backdrop-blur-sm transition hover:border-cyan-300/40 hover:bg-white/[0.09]">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-300/15 text-cyan-200"><Icon className="h-5 w-5" /></div>
                <h2 className="text-base font-bold text-white sm:text-lg">{title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-300">{body}</p>
              </article>
            ))}
          </div>

          <div className="mt-14 flex flex-col items-center">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-100/75">Your workspace is ready when you are</p>
            <button type="button" onClick={onConnect} className="group inline-flex min-h-14 items-center justify-center gap-3 rounded-full bg-cyan-300 px-8 py-4 text-sm font-extrabold text-[#062430] shadow-[0_12px_40px_rgba(34,211,238,0.22)] transition hover:-translate-y-0.5 hover:bg-cyan-200 focus:outline-none focus:ring-4 focus:ring-cyan-100/30">
              Connect your Agent to Proceed <ArrowRight className="h-5 w-5 transition group-hover:translate-x-1" />
            </button>
            <p className="mt-4 flex items-center gap-2 text-xs text-slate-400"><ShieldCheck className="h-4 w-4 text-cyan-300" /> Use your own provider API key. No owner-funded default key.</p>
          </div>
        </section>
        <footer className="border-t border-white/10 py-5 text-center text-xs text-slate-500">OmniVox · Every Word into Work</footer>
      </div>
    </main>
  );
}
