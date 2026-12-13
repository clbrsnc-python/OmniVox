import React from 'react';
import { ArrowRight, AudioLines, Languages, ShieldCheck, Sparkles, FileText, MessageCircle } from 'lucide-react';
import { OmniVoxLogo } from './OmniVoxLogo.tsx';

interface WelcomeScreenProps { onConnect: () => void; }

const highlights = [
  { icon: AudioLines, title: 'Capture live voice & recordings', body: 'Record live voice directly or upload audio, then turn speech into clear, usable text.' },
  { icon: Languages, title: 'Work across languages', body: 'Process Bengali, English and Hindi content with multilingual support.' },
  { icon: FileText, title: 'Refine and organise content', body: 'Synchronise edits, prepare structured notes and keep the original workflow.' },
  { icon: MessageCircle, title: 'Ask grounded questions', body: 'Explore completed transcripts with answers tied to their content.' },
];

export default function WelcomeScreen({ onConnect }: WelcomeScreenProps) {
  return (
    <main className="min-h-dvh w-full overflow-x-hidden bg-[#061D2A] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden="true">
        <div className="absolute -top-40 right-[-8rem] h-[34rem] w-[34rem] rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute bottom-20 left-[-10rem] h-[30rem] w-[30rem] rounded-full bg-blue-600/20 blur-3xl" />
      </div>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-7xl flex-col px-4 py-[clamp(0.75rem,2vh,1.5rem)] sm:px-8 lg:px-12">
        <header className="flex shrink-0 items-center justify-center sm:justify-start">
          <OmniVoxLogo variant="compact" />
        </header>

        <section className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col justify-center py-2 text-center sm:py-3">
          <div className="mx-auto mb-2 inline-flex shrink-0 items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-200 sm:text-xs">
            <Sparkles className="h-3.5 w-3.5" /> Welcome to OmniVox
          </div>
          <h1 className="font-brand shrink-0 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Every Word <span className="text-cyan-300">into Work.</span>
          </h1>
          <p className="mx-auto mt-2 max-w-3xl shrink-0 text-sm leading-5 text-slate-300 sm:mt-3 sm:text-base sm:leading-6">
            Capture live voice or upload recordings, turn speech into text, and bring your transcripts into one focused workspace. Edit, synchronise and explore your content in English, Bengali and Hindi.
          </p>

          <div className="mt-4 grid shrink-0 grid-cols-2 gap-2 text-left sm:mt-5 sm:gap-3">
            {highlights.map(({ icon: Icon, title, body }) => (
              <article key={title} className="rounded-xl border border-white/10 bg-white/[0.06] p-3 shadow-lg shadow-black/10 backdrop-blur-sm transition hover:border-cyan-300/40 hover:bg-white/[0.09] sm:rounded-2xl sm:p-4">
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-300/15 text-cyan-200 sm:mb-2.5 sm:h-9 sm:w-9"><Icon className="h-4 w-4 sm:h-5 sm:w-5" /></div>
                <h2 className="text-xs font-bold leading-4 text-white sm:text-sm sm:leading-5">{title}</h2>
                <p className="mt-1 text-[11px] leading-4 text-slate-300 sm:text-xs sm:leading-5">{body}</p>
              </article>
            ))}
          </div>

          <div className="mt-4 flex shrink-0 flex-col items-center sm:mt-5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-100/75 sm:text-xs">Connect Gemini or Groq once. OmniVox handles model selection.</p>
            <button type="button" onClick={onConnect} className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cyan-300 px-6 py-3 text-xs font-extrabold text-[#062430] shadow-[0_12px_40px_rgba(34,211,238,0.22)] transition hover:-translate-y-0.5 hover:bg-cyan-200 focus:outline-none focus:ring-4 focus:ring-cyan-100/30 sm:min-h-12 sm:px-8 sm:text-sm">
              Connect an API key to begin <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1 sm:h-5 sm:w-5" />
            </button>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400 sm:text-xs"><ShieldCheck className="h-3.5 w-3.5 text-cyan-300" /> Use your own provider API key. No owner-funded default key.</p>
          </div>
        </section>
        <footer className="flex shrink-0 flex-col items-center justify-between gap-1 border-t border-white/10 py-2 text-center text-[10px] text-slate-400 sm:flex-row sm:gap-3 sm:text-xs sm:text-left">
          <span>@2026| OmniVox</span>
          <span>Designed &amp; Developed by: <b className="font-bold text-white">Dr Joydip Chandra</b></span>
        </footer>
      </div>
    </main>
  );
}
