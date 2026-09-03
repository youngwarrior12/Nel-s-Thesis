import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import mammoth from 'mammoth';
import developerPhoto from './assets/developer.jpg';
import logo from './assets/logo.png';
import {
  UploadCloud, FileText, CheckCircle2, AlertTriangle, XCircle,
  Loader2, Sparkles, RotateCcw, ChevronDown, ChevronRight, Lock, Heart, HelpCircle, MessageSquare, Send
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Backend API — the Flask server in ../backend
// ---------------------------------------------------------------------------
const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:5000';

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------
const C = {
  bg: '#F8F9FB',
  panel: '#FFFFFF',
  panelBorder: '#E4E7EC',
  ink: '#101828',
  inkSoft: '#667085',
  ochre: '#F79009',
  ochreSoft: '#FFFAEB',
  rust: '#D92D20',
  rustSoft: '#FEF3F2',
  moss: '#079455',
  mossSoft: '#ECFDF3',
  slate: '#4F46E5',
  slateSoft: '#EEF2FF',
  line: '#EAECF0',
};

const display = { fontFamily: "'Inter', sans-serif", fontWeight: 700, letterSpacing: '-0.01em' };
const mono = { fontFamily: "'IBM Plex Mono', ui-monospace, monospace" };

// ---------------------------------------------------------------------------
// UMaT thesis structure, per "Format for the Presentation of Theses and
// Project Reports" (UMaT, Tarkwa, rev. 2011), Section 2.1 & 2.2.
// ---------------------------------------------------------------------------
const EXPECTED_SECTIONS = [
  { key: 'declaration', label: "Candidate's Declaration", aliases: ['declaration'], required: true },
  { key: 'abstract', label: 'Abstract', aliases: ['abstract'], required: true },
  { key: 'dedication', label: 'Dedication', aliases: ['dedication'], required: false },
  { key: 'acknowledgements', label: 'Acknowledgements', aliases: ['acknowledgement'], required: true },
  { key: 'toc', label: 'Table of Contents', aliases: ['table of contents'], required: true },
  { key: 'lof', label: 'List of Figures', aliases: ['list of figures'], required: true },
  { key: 'lot', label: 'List of Tables', aliases: ['list of tables'], required: true },
  { key: 'symbols', label: 'List of Symbols', aliases: ['list of symbols'], required: false },
  { key: 'nomenclature', label: 'Nomenclature', aliases: ['nomenclature'], required: false },
  { key: 'introduction', label: 'Introductory Chapter', aliases: ['introduction', 'chapter one', 'chapter 1'], required: true },
  { key: 'literature', label: 'Literature Review (central chapter)', aliases: ['literature review', 'review of literature', 'chapter two', 'chapter 2'], required: true },
  { key: 'methodology', label: 'Methodology / Data & Procedure (central chapter)', aliases: ['methodology', 'research method', 'materials and method', 'data collection', 'chapter three', 'chapter 3'], required: true },
  { key: 'conclusion', label: 'Concluding Chapter — Conclusions & Recommendations', aliases: ['conclusion', 'recommendation'], required: true },
  { key: 'references', label: 'References', aliases: ['references'], required: true },
  { key: 'appendices', label: 'Appendices', aliases: ['appendix', 'appendices'], required: false },
];

// Abstract word limits from Section 2.1.3 of the guide
const ABSTRACT_LIMIT_STANDARD = 250; // project report / MSc / MPhil
const ABSTRACT_LIMIT_DOCTORATE = 500; // PhD

// Note: the guide's style/formatting rules used to be baked in here for the
// AI prompt. They now live in backend/app.py's GUIDE_NOTES constant, since
// that's where the actual API call happens.

const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

// ---------------------------------------------------------------------------
// Monetization config — edit these before sharing the app
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// EDIT ME — About the developer
// Replace every value below with your own. Your photo: swap out the file at
// src/assets/developer.jpg for your own image, keeping that exact filename
// (or change the import above if you'd rather use a different filename/type).
// ---------------------------------------------------------------------------
const DEVELOPER = {
  name: 'PETER NELSON',
  role: 'Final-year Mining Engineering student, UMaT',
  email: 'innocentsoul422@gmail.com',
  // Add, remove, or edit as many of these as you like.
  socials: [
    { label: 'WhatsApp', url: 'https://wa.me/233206037215' },
    { label: 'Instagram', url: 'https://www.instagram.com/nelsonpeter7461?igsh=ZTUwaTJ0enBpMHUx' },
  ],
};

// ---------------------------------------------------------------------------
// EDIT ME — Acknowledgements, thesis-style. Add, remove, or reorder lines
// freely; each one renders on its own.
// ---------------------------------------------------------------------------
const ACKNOWLEDGEMENTS = [
  'I thank the heavens for the strength and guidance to build this project.',
  'To my friends and coursemates who tested this tool and gave feedback — thank you.',
];

// ---------------------------------------------------------------------------
// EDIT ME — App branding
// ---------------------------------------------------------------------------
const APP_NAME = 'Nel\'s Thesis Checker';
const APP_TAGLINE = 'Nel · Personal Review Tool';

const PURCHASE_OPTIONS = [
  { key: 'single', label: 'Single Check', price: 'GHS 9', desc: '1 full review', recurring: false },
  { key: 'double', label: 'Double Check', price: 'GHS 15', desc: '2 full reviews', recurring: false },
  { key: 'subscription_monthly', label: 'Monthly', price: 'GHS 30/mo', desc: '2 reviews every month, auto-renews', recurring: true },
  { key: 'subscription_quarterly', label: 'Quarterly', price: 'GHS 80/quarter', desc: '5 reviews every quarter, auto-renews', recurring: true },
]; // edit prices to match your Paystack config exactly

// ---------------------------------------------------------------------------
// EDIT ME — Frequently Asked Questions. Add, remove, or edit freely — keep
// answers honest and specific to how the app actually works.
// ---------------------------------------------------------------------------
const FAQ_ITEMS = [
  {
    q: 'What does the free plan check?',
    a: 'Structure only — whether your thesis has the sections UMaT\'s format guide requires (Declaration, Abstract, Acknowledgements, chapters, References, etc.), correct heading hierarchy, and abstract word count.',
  },
  {
    q: 'What do I get with a full review?',
    a: 'Figures & Tables checks, Harvard-style reference cross-checking, and a full AI read-through of your entire thesis for grammar, clarity, and citation consistency — with problems highlighted directly in your own text.',
  },
  {
    q: 'How much does it cost, and how do I pay?',
    a: 'Choose a one-time Single or Double Check (pay once, no renewal), or a Monthly/Quarterly subscription for recurring access — prices and what\'s included are shown on the payment screen. Pay via MTN, Telecel, or AirtelTigo Mobile Money, or by card, through Paystack\'s secure checkout.',
  },
  {
    q: 'Is my thesis text stored anywhere?',
    a: 'Your document is processed to run the checks and sent securely to our AI provider for the writing review — it is not stored on our servers beyond that.',
  },
  {
    q: 'Is this an official UMaT tool?',
    a: 'No — this is an independent tool built by a UMaT student, checked against the university\'s published thesis format guide. It is not run or endorsed by the university.',
  },
  {
    q: 'I have a problem with my payment or a code — who do I contact?',
    a: 'Use the feedback form below, or reach out via the contact details in the About the Developer section (the small photo icon next to the logo, top left).',
  },
];

// ---------------------------------------------------------------------------
// Deterministic structural analysis (no API call)
// ---------------------------------------------------------------------------
function analyzeStructure(html, rawText, expectedSections = EXPECTED_SECTIONS) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const elements = Array.from(doc.body.children);

  const chapters = [];
  const allHeadings = [];
  let current = null;

  elements.forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-4]$/.test(tag)) {
      const level = parseInt(tag[1], 10);
      const text = norm(el.textContent);
      allHeadings.push({ level, text });
      if (level === 1) {
        current = { title: text, words: 0 };
        chapters.push(current);
      }
    } else if (current) {
      current.words += wordCount(el.textContent || '');
    }
  });

  const sectionResults = expectedSections.map((sec) => {
    const found = chapters.find((c) =>
      sec.aliases.some((a) => c.title.toLowerCase().includes(a))
    );
    return { ...sec, found: !!found, matchedTitle: found ? found.title : null, words: found ? found.words : 0 };
  });

  const hierarchyIssues = [];
  let prevLevel = 1;
  allHeadings.forEach((h) => {
    if (h.level - prevLevel > 1) {
      hierarchyIssues.push(`"${h.text}" jumps from H${prevLevel} to H${h.level} — a heading level may be skipped.`);
    }
    prevLevel = h.level;
  });

  const countOccurrences = (matches) => {
    const counts = {};
    matches.forEach((m) => { counts[m[1]] = (counts[m[1]] || 0) + 1; });
    return counts;
  };
  const figCounts = countOccurrences([...rawText.matchAll(/Figure\s+(\d+(?:\.\d+)?)/gi)]);
  const tblCounts = countOccurrences([...rawText.matchAll(/Table\s+(\d+(?:\.\d+)?)/gi)]);
  const singleMention = (counts) => Object.keys(counts).filter((k) => counts[k] === 1);

  const referencesHeadingIdx = elements.findIndex(
    (el) => /^h[1-3]$/.test(el.tagName.toLowerCase()) && /references/i.test(el.textContent) && !/bibliography/i.test(el.textContent)
  );
  const bibliographyHeadingIdx = elements.findIndex(
    (el) => /^h[1-3]$/.test(el.tagName.toLowerCase()) && /bibliography/i.test(el.textContent)
  );
  const refSourceIdx = referencesHeadingIdx !== -1 ? referencesHeadingIdx : bibliographyHeadingIdx;
  let refEntries = [];
  if (refSourceIdx !== -1) {
    for (let i = refSourceIdx + 1; i < elements.length; i++) {
      const el = elements[i];
      if (/^h[1-3]$/.test(el.tagName.toLowerCase())) break;
      const text = norm(el.textContent);
      if (text.length > 5) refEntries.push(text);
    }
  }

  const authorYearCitations = [...rawText.matchAll(/\(([A-Z][A-Za-z\-]+(?:\s(?:et al\.?|and|&)\s[A-Za-z\-]+)?,?\s(?:19|20)\d{2}[a-z]?)\)/g)].map((m) => m[1]);
  const numericCitations = [...rawText.matchAll(/\[(\d+(?:,\s?\d+)*)\]/g)].map((m) => m[1]);

  let unmatchedCitations = 0;
  authorYearCitations.forEach((c) => {
    const surname = c.split(',')[0].split(' ')[0].toLowerCase();
    if (!refEntries.some((r) => r.toLowerCase().includes(surname))) unmatchedCitations++;
  });

  // Abstract word-limit check (Section 2.1.3 of the guide: 250 words standard, 500 for PhD)
  const abstractChapter = chapters.find((c) => /abstract/i.test(c.title));
  const abstractCheck = abstractChapter
    ? {
        words: abstractChapter.words,
        overStandard: abstractChapter.words > ABSTRACT_LIMIT_STANDARD,
        overDoctorate: abstractChapter.words > ABSTRACT_LIMIT_DOCTORATE,
      }
    : null;

  return {
    chapters,
    sectionResults,
    hierarchyIssues,
    abstractCheck,
    figures: { total: Object.keys(figCounts).length, singleMention: singleMention(figCounts) },
    tables: { total: Object.keys(tblCounts).length, singleMention: singleMention(tblCounts) },
    references: {
      entryCount: refEntries.length,
      authorYearCount: authorYearCitations.length,
      numericCount: numericCitations.length,
      unmatchedCitations,
      bibliographyViolation: bibliographyHeadingIdx !== -1,
      notHarvardStyle: numericCitations.length > 2 && numericCitations.length > authorYearCitations.length,
    },
  };
}

// ---------------------------------------------------------------------------
// AI writing-quality pass — proxied through the Flask backend so the
// Anthropic API key never touches the browser
// ---------------------------------------------------------------------------
async function runWritingAnalysis(rawText, studentId) {
  const response = await fetch(`${API_BASE}/api/writing-analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ student_id: studentId, text: rawText }),
  });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    const err = new Error(data.error || `API error ${response.status}`);
    err.limitReached = !!data.limit_reached;
    err.used = data.used;
    err.limit = data.limit;
    throw err;
  }
  return JSON.parse(data.report);
}

// ---------------------------------------------------------------------------
// Small presentational helpers
// ---------------------------------------------------------------------------
function SeverityIcon({ severity, size = 16 }) {
  if (severity === 'error') return <XCircle size={size} color={C.rust} />;
  if (severity === 'warning') return <AlertTriangle size={size} color={C.ochre} />;
  return <CheckCircle2 size={size} color={C.slate} />;
}

// Locates each issue's excerpt inside the full document text and splits the
// text into a sequence of plain / highlighted segments, in reading order.
function buildHighlightedSegments(rawText, issues) {
  const matches = [];
  (issues || []).forEach((issue) => {
    if (!issue.excerpt) return;
    const pos = rawText.indexOf(issue.excerpt);
    if (pos !== -1) matches.push({ start: pos, end: pos + issue.excerpt.length, issue });
  });
  matches.sort((a, b) => a.start - b.start);

  // Drop overlapping matches so highlights never nest/collide
  const clean = [];
  let lastEnd = -1;
  matches.forEach((m) => {
    if (m.start >= lastEnd) {
      clean.push(m);
      lastEnd = m.end;
    }
  });

  const segments = [];
  let cursor = 0;
  clean.forEach((m) => {
    if (m.start > cursor) segments.push({ type: 'text', content: rawText.slice(cursor, m.start) });
    segments.push({ type: 'highlight', content: rawText.slice(m.start, m.end), issue: m.issue });
    cursor = m.end;
  });
  if (cursor < rawText.length) segments.push({ type: 'text', content: rawText.slice(cursor) });
  return { segments, matchedCount: clean.length, totalCount: (issues || []).length };
}

function DocumentReader({ rawText, issues }) {
  const [activeIssue, setActiveIssue] = useState(null);
  const { segments, matchedCount, totalCount } = useMemo(
    () => buildHighlightedSegments(rawText, issues),
    [rawText, issues]
  );

  const severityColor = (sev) => (sev === 'error' ? C.rust : sev === 'warning' ? C.ochre : C.slate);
  const severityBg = (sev) => (sev === 'error' ? C.rustSoft : sev === 'warning' ? C.ochreSoft : C.slateSoft);

  return (
    <div className="flex flex-col gap-3">
      {matchedCount < totalCount && (
        <div style={{ fontSize: 11, color: C.inkSoft }}>
          {matchedCount} of {totalCount} flagged passages could be matched exactly in your document and are highlighted below.
        </div>
      )}
      <div className="flex flex-col md:flex-row gap-4">
        <div
          style={{ background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, maxHeight: 480, overflowY: 'auto', fontSize: 13.5, lineHeight: 1.7 }}
          className="p-4 flex-1 min-w-0"
        >
          {segments.map((seg, i) =>
            seg.type === 'text' ? (
              seg.content.split('\n').map((line, j, arr) => (
                <React.Fragment key={`${i}-${j}`}>
                  {line}
                  {j < arr.length - 1 && <br />}
                </React.Fragment>
              ))
            ) : (
              <mark
                key={i}
                onClick={() => setActiveIssue(seg.issue)}
                style={{
                  background: severityBg(seg.issue.severity),
                  color: C.ink,
                  borderBottom: `2px solid ${severityColor(seg.issue.severity)}`,
                  cursor: 'pointer',
                  padding: '0 1px',
                  borderRadius: 2,
                }}
              >
                {seg.content}
              </mark>
            )
          )}
        </div>
        <div style={{ width: 260 }} className="shrink-0">
          {activeIssue ? (
            <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 10, position: 'sticky', top: 16 }} className="p-3">
              <div className="flex items-center gap-1.5 mb-1.5">
                <SeverityIcon severity={activeIssue.severity} size={14} />
                <span style={{ ...mono, fontSize: 10, color: C.inkSoft, letterSpacing: '0.05em' }} className="uppercase">{activeIssue.category}</span>
              </div>
              <div style={{ fontSize: 13 }} className="mb-1.5"><strong>{activeIssue.issue}</strong></div>
              <div style={{ fontSize: 13, color: C.inkSoft }}>{activeIssue.fix}</div>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: C.inkSoft, border: `1px dashed ${C.panelBorder}`, borderRadius: 10 }} className="p-3">
              Tap a highlighted passage in the text to see what's wrong and what to do instead.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }) {
  const toneColor = { good: C.moss, warn: C.ochre, bad: C.rust, neutral: C.slate }[tone] || C.slate;
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 10 }} className="px-4 py-3 flex-1 min-w-[130px]">
      <div style={{ ...mono, color: C.inkSoft, fontSize: 11, letterSpacing: '0.06em' }} className="uppercase mb-1">{label}</div>
      <div style={{ ...display, color: toneColor, fontSize: 26, lineHeight: 1 }}>{value}</div>
    </div>
  );
}

function Section({ title, icon, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 12 }} className="overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-5 py-4"
        style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
      >
        <div className="flex items-center gap-2" style={{ ...display, color: C.ink, fontSize: 19 }}>
          {icon}{title}
        </div>
        {open ? <ChevronDown size={18} color={C.inkSoft} /> : <ChevronRight size={18} color={C.inkSoft} />}
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </div>
  );
}

function FeedbackForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | done | error

  const submit = async () => {
    if (!message.trim()) return;
    setStatus('sending');
    try {
      const res = await fetch(`${API_BASE}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error();
      setStatus('done');
      setMessage('');
    } catch (e) {
      setStatus('error');
    }
  };

  return (
    <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 14 }} className="p-6 mt-4">
      <div className="flex items-center gap-2 mb-3">
        <MessageSquare size={18} color={C.ochre} />
        <span style={{ ...display, fontSize: 18, color: C.ink }}>Feedback</span>
      </div>
      {status === 'done' ? (
        <div className="flex items-center gap-2 text-sm" style={{ color: C.moss }}>
          <CheckCircle2 size={16} /> Thanks — your feedback was sent.
        </div>
      ) : (
        <>
          <p style={{ fontSize: 13, color: C.inkSoft }} className="mb-3">
            Found a bug, have a suggestion, or a question about a payment? Tell us here.
          </p>
          <div className="flex flex-wrap gap-2 mb-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (optional)"
              style={{ border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, background: C.bg, flex: '1 1 140px' }}
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (optional, if you want a reply)"
              style={{ border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, background: C.bg, flex: '2 1 200px' }}
            />
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Your feedback…"
            rows={3}
            style={{ width: '100%', border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, background: C.bg, marginBottom: 8 }}
          />
          <button
            onClick={submit}
            disabled={status === 'sending' || !message.trim()}
            className="px-4 py-2 rounded-lg text-sm flex items-center gap-1.5"
            style={{ background: C.ochre, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600, opacity: status === 'sending' || !message.trim() ? 0.6 : 1 }}
          >
            <Send size={14} /> {status === 'sending' ? 'Sending…' : 'Send feedback'}
          </button>
          {status === 'error' && (
            <div style={{ color: C.rust, fontSize: 12 }} className="mt-2">Couldn't send — try again in a moment.</div>
          )}
        </>
      )}
    </div>
  );
}

function LockedTeaser({ description }) {
  const scrollToPaywall = () => {
    document.getElementById('paywall')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  return (
    <div className="flex flex-col items-center text-center gap-2 py-6">
      <Lock size={22} color={C.ochre} />
      <div style={{ fontSize: 13, color: C.inkSoft }} className="max-w-xs">{description}</div>
      <button
        onClick={scrollToPaywall}
        className="mt-1 px-3 py-1.5 rounded-lg text-sm"
        style={{ background: C.ochre, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
      >
        Unlock Premium
      </button>
    </div>
  );
}

function Paywall({ codeInput, setCodeInput, onRedeem, redeemStatus, email, setEmail, purchaseType, setPurchaseType, onSubscribe, subscribeStatus, subscribeError }) {
  const selected = PURCHASE_OPTIONS.find((p) => p.key === purchaseType) || PURCHASE_OPTIONS[0];
  return (
    <div id="paywall" style={{ background: C.panel, border: `2px solid ${C.ochre}`, borderRadius: 14 }} className="p-6">
      <div className="flex items-center gap-2 mb-2">
        <Sparkles size={18} color={C.ochre} />
        <span style={{ ...display, fontSize: 20 }}>Unlock Premium</span>
      </div>
      <p style={{ fontSize: 13, color: C.inkSoft }} className="mb-4 max-w-md">
        Figures &amp; Tables checks, Harvard reference cross-checking, and the full-document AI writing review are premium.
      </p>

      <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-1.5 font-medium">Choose an option</div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {PURCHASE_OPTIONS.map((p) => (
          <button
            key={p.key}
            onClick={() => setPurchaseType(p.key)}
            className="px-3 py-2 rounded-lg text-left"
            style={{
              border: `1px solid ${purchaseType === p.key ? C.ochre : C.panelBorder}`,
              background: purchaseType === p.key ? C.ochreSoft : 'transparent',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>{p.label} — {p.price}</div>
            <div style={{ fontSize: 11, color: C.inkSoft }}>{p.desc}</div>
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-1.5 font-medium">Pay with MTN, Telecel, AirtelTigo MoMo, or card</div>
      <div className="flex flex-wrap gap-2 items-center mb-1">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          style={{ border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, background: C.bg, width: 200 }}
        />
        <button
          onClick={onSubscribe}
          disabled={subscribeStatus === 'loading' || !email.trim()}
          className="px-4 py-2.5 rounded-lg text-sm"
          style={{ background: C.ochre, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600, opacity: subscribeStatus === 'loading' || !email.trim() ? 0.6 : 1 }}
        >
          {subscribeStatus === 'loading' ? 'Opening Paystack…' : selected.recurring ? `Subscribe — ${selected.price}` : `Pay ${selected.price}`}
        </button>
      </div>
      {subscribeStatus === 'error' && (
        <div style={{ color: C.rust, fontSize: 12 }} className="mb-2">{subscribeError || "Couldn't start checkout — try again in a moment."}</div>
      )}
      <div style={{ fontSize: 11, color: C.inkSoft }} className="mb-4">
        Opens Paystack's secure checkout in a new tab. You'll pick MoMo or card there
        {selected.recurring ? '.' : ' — after paying, you\'ll get a code automatically.'}
      </div>

      <div style={{ borderTop: `1px solid ${C.line}` }} className="pt-4">
        <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-1.5 font-medium">Already have a code?</div>
        <div className="flex flex-wrap gap-2 items-center">
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="e.g. AB12CD34"
            style={{ border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, background: C.bg, width: 150 }}
          />
          <button
            onClick={onRedeem}
            disabled={redeemStatus === 'checking'}
            className="px-3 py-2.5 rounded-lg text-sm"
            style={{ background: 'transparent', border: `1px solid ${C.panelBorder}`, color: C.ink, cursor: 'pointer' }}
          >
            {redeemStatus === 'checking' ? 'Checking…' : 'Redeem'}
          </button>
        </div>
        {redeemStatus === 'error' && (
          <div style={{ color: C.rust, fontSize: 12 }} className="mt-2">That code isn't valid or was already used.</div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main app
// ---------------------------------------------------------------------------
export default function UMaTThesisChecker() {
  const [fileName, setFileName] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | parsing | ready | error
  const [errorMsg, setErrorMsg] = useState('');
  const [rawText, setRawText] = useState('');
  const [structure, setStructure] = useState(null);
  const [aiStatus, setAiStatus] = useState('idle'); // idle | loading | done | error | limit_reached
  const [aiReport, setAiReport] = useState(null);
  const [reviewLimitInfo, setReviewLimitInfo] = useState(null); // { used, limit }
  const [dragOver, setDragOver] = useState(false);
  const [showAboutDropdown, setShowAboutDropdown] = useState(false);
  const [showAckDropdown, setShowAckDropdown] = useState(false);
  const inputRef = useRef(null);

  // Every browser gets a random id on first visit, kept in localStorage, so
  // the backend can remember "this device already unlocked premium" without
  // requiring a login. (Trade-off: unlock is per-browser, not per-person —
  // clearing site data or switching devices means redeeming again.)
  const [studentId] = useState(() => {
    let id = localStorage.getItem('umat-thesis-checker-student-id');
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem('umat-thesis-checker-student-id', id);
    }
    return id;
  });

  // Premium / paywall state
  const [premiumUnlocked, setPremiumUnlocked] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [redeemStatus, setRedeemStatus] = useState('idle'); // idle | checking | error | success
  const [subscribeEmail, setSubscribeEmail] = useState('');
  const [purchaseType, setPurchaseType] = useState('double');
  const [subscribeStatus, setSubscribeStatus] = useState('idle'); // idle | loading | error
  const [issuedCode, setIssuedCode] = useState(null); // shown once, right after a successful payment

  // Admin (code management) state
  const [showAdmin, setShowAdmin] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminPassInput, setAdminPassInput] = useState('');
  const [adminCodesText, setAdminCodesText] = useState('');
  const [adminAvailableCount, setAdminAvailableCount] = useState(null);
  const [adminMessage, setAdminMessage] = useState('');
  const [adminFeedback, setAdminFeedback] = useState(null); // null = not loaded yet
  const [adminFeedbackLoading, setAdminFeedbackLoading] = useState(false);

  // Visiting the app with ?admin=1 in the URL also opens the admin panel —
  // more reliable than hunting for the small "admin" link at the bottom.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('admin')) {
      setShowAdmin(true);
    }
  }, []);

  // Load this student's unlock status once, on mount
  useEffect(() => {
    fetch(`${API_BASE}/api/status?student_id=${encodeURIComponent(studentId)}`)
      .then((r) => r.json())
      .then((data) => setPremiumUnlocked(!!data.unlocked))
      .catch(() => { /* backend not reachable yet — stays on the free plan */ });
  }, [studentId]);

  // Run the AI writing-quality pass only once premium is unlocked and a
  // document is loaded — keeps API calls off the free tier entirely, and
  // the backend re-checks unlock status server-side too.
  useEffect(() => {
    if (premiumUnlocked && structure && aiStatus === 'idle') {
      setAiStatus('loading');
      runWritingAnalysis(rawText, studentId)
        .then((report) => {
          setAiReport(report);
          setAiStatus('done');
          fetch(`${API_BASE}/api/reviews/remaining?student_id=${encodeURIComponent(studentId)}`)
            .then((r) => r.json())
            .then((d) => { if (d.ok) setReviewLimitInfo({ used: d.used, limit: d.limit, remaining: d.remaining }); })
            .catch(() => {});
        })
        .catch((err) => {
          if (err.limitReached) {
            setReviewLimitInfo({ used: err.used, limit: err.limit });
            setAiStatus('limit_reached');
          } else {
            setAiStatus('error');
          }
        });
    }
  }, [premiumUnlocked, structure]);

  // If Paystack just redirected back here after checkout, the URL will have
  // ?reference=... — confirm the payment actually succeeded, then show the
  // student their auto-issued code.
  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get('reference');
    if (!reference) return;
    fetch(`${API_BASE}/api/paystack/verify?reference=${encodeURIComponent(reference)}&student_id=${encodeURIComponent(studentId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.ok && data.unlocked) {
          setPremiumUnlocked(true);
          if (!data.already_processed) setIssuedCode({ code: data.code || null, reviews: data.reviews });
        }
      })
      .catch(() => {})
      .finally(() => {
        // Clean the reference out of the URL so refreshing doesn't re-trigger this
        const url = new URL(window.location.href);
        url.searchParams.delete('reference');
        window.history.replaceState({}, '', url.toString());
      });
  }, [studentId]);

  const [subscribeError, setSubscribeError] = useState('');

  const handleSubscribe = async () => {
    const email = subscribeEmail.trim();
    if (!email) return;
    setSubscribeStatus('loading');
    setSubscribeError('');
    try {
      const res = await fetch(`${API_BASE}/api/paystack/initialize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId, email, purchase_type: purchaseType }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSubscribeError(data.error || `Server returned ${res.status}`);
        setSubscribeStatus('error');
        return;
      }
      window.open(data.authorization_url, '_blank');
      setSubscribeStatus('idle');
    } catch (e) {
      setSubscribeError('Could not reach the backend — is it running?');
      setSubscribeStatus('error');
    }
  };

  const handleRedeem = async () => {
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    setRedeemStatus('checking');
    try {
      const res = await fetch(`${API_BASE}/api/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId, code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRedeemStatus('error');
        return;
      }
      setPremiumUnlocked(true);
      setRedeemStatus('success');
    } catch (e) {
      setRedeemStatus('error');
    }
  };

  const refreshAdminCount = async (passphrase) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/codes/count`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase }),
      });
      const data = await res.json();
      setAdminAvailableCount(data.ok ? data.count : 0);
    } catch (e) {
      setAdminAvailableCount(0);
    }
  };

  const fetchAdminFeedback = async () => {
    setAdminFeedbackLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: adminPassInput }),
      });
      const data = await res.json();
      setAdminFeedback(data.ok ? data.feedback : []);
    } catch (e) {
      setAdminFeedback([]);
    } finally {
      setAdminFeedbackLoading(false);
    }
  };

  const checkAdmin = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: adminPassInput }),
      });
      const data = await res.json();
      if (data.ok) {
        setAdminUnlocked(true);
        setAdminMessage('');
        refreshAdminCount(adminPassInput);
      } else {
        setAdminMessage('Wrong passphrase.');
      }
    } catch (e) {
      setAdminMessage('Could not reach the backend — is it running?');
    }
  };

  const generateCodes = async (n = 10, reviews = 2) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/codes/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: adminPassInput, n, reviews }),
      });
      const data = await res.json();
      if (data.ok) {
        setAdminCodesText(data.codes.join('\n'));
        setAdminAvailableCount(data.count);
        setAdminMessage(`Generated ${data.codes.length} new ${reviews}-review codes — copy them out to give to students.`);
      } else {
        setAdminMessage(data.error || 'Failed to generate codes.');
      }
    } catch (e) {
      setAdminMessage('Could not reach the backend — is it running?');
    }
  };

  const addCodes = async () => {
    const newCodes = adminCodesText.split('\n').map((c) => c.trim()).filter(Boolean);
    if (newCodes.length === 0) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/codes/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: adminPassInput, codes: newCodes }),
      });
      const data = await res.json();
      if (data.ok) {
        setAdminAvailableCount(data.count);
        setAdminMessage(`Added. ${data.count} codes now in the pool.`);
        setAdminCodesText('');
      } else {
        setAdminMessage(data.error || 'Failed to save codes.');
      }
    } catch (e) {
      setAdminMessage('Could not reach the backend — is it running?');
    }
  };

  const reset = () => {
    setFileName(null); setStatus('idle'); setErrorMsg('');
    setRawText(''); setStructure(null); setAiStatus('idle'); setAiReport(null);
  };

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.docx')) {
      setStatus('error');
      setErrorMsg('That file isn’t a .docx. Export your thesis from Word as .docx and try again.');
      return;
    }
    setFileName(file.name);
    setStatus('parsing');
    setErrorMsg('');
    try {
      const arrayBuffer = await file.arrayBuffer();
      const [htmlResult, textResult] = await Promise.all([
        mammoth.convertToHtml({ arrayBuffer }),
        mammoth.extractRawText({ arrayBuffer }),
      ]);
      const text = textResult.value || '';
      const struct = analyzeStructure(htmlResult.value, text);
      setRawText(text);
      setStructure(struct);
      setStatus('ready');
    } catch (e) {
      setStatus('error');
      setErrorMsg('Couldn’t read that file. Make sure it’s a valid, unlocked .docx exported from Word.');
    }
  }, []);

  const onDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  // Derived readiness numbers
  const requiredResults = structure ? structure.sectionResults.filter((s) => s.required) : [];
  const sectionsFound = requiredResults.filter((s) => s.found).length;
  const sectionsTotal = requiredResults.length || EXPECTED_SECTIONS.filter((s) => s.required).length;
  const structureFlags = structure
    ? (sectionsTotal - sectionsFound) + structure.hierarchyIssues.length + (structure.abstractCheck?.overStandard ? 1 : 0)
    : 0;
  const structureReadiness = structure
    ? Math.round((sectionsFound / sectionsTotal) * 85 + (structure.hierarchyIssues.length === 0 ? 15 : 5))
    : 0;
  const fullReadiness = structure
    ? Math.round(
        (sectionsFound / sectionsTotal) * 50 +
        (structure.hierarchyIssues.length === 0 ? 10 : 3) +
        (structure.references.entryCount > 0 ? 15 : 0) +
        (aiStatus === 'done' ? (aiReport.score / 10) * 25 : 5)
      )
    : 0;
  const readiness = premiumUnlocked ? fullReadiness : structureReadiness;

  const maxWords = structure ? Math.max(1, ...structure.chapters.map((c) => c.words)) : 1;

  return (
    <div style={{ background: C.bg, minHeight: '100vh', color: C.ink }} className="w-full">
      <style>{`.strata:hover { filter: brightness(0.96); }`}</style>

      <div className="max-w-5xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1 flex-wrap">
              <button
                onClick={reset}
                className="flex items-center gap-2"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
                title="Back to start"
              >
                <img src={logo} alt="Logo" style={{ width: 22, height: 22, objectFit: 'contain', borderRadius: 5 }} />
                <span style={{ ...mono, color: C.inkSoft, fontSize: 12, letterSpacing: '0.08em' }} className="uppercase">{APP_TAGLINE}</span>
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => { setShowAboutDropdown((v) => !v); setShowAckDropdown(false); }}
                  title="About the developer"
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}
                >
                  <img
                    src={developerPhoto}
                    alt={DEVELOPER.name}
                    style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${showAboutDropdown ? C.ochre : C.panelBorder}` }}
                  />
                </button>
                {showAboutDropdown && (
                  <>
                    <div onClick={() => setShowAboutDropdown(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                    <div
                      style={{
                        position: 'absolute', top: '100%', left: 0, marginTop: 8, width: 300, maxWidth: '85vw',
                        background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 12,
                        boxShadow: '0 10px 30px rgba(16,24,40,0.12)', zIndex: 41, padding: 16,
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={developerPhoto}
                          alt={DEVELOPER.name}
                          style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${C.panelBorder}` }}
                        />
                        <div className="min-w-0">
                          <div style={{ ...display, fontSize: 15, color: C.ink }}>{DEVELOPER.name}</div>
                          <div style={{ fontSize: 12, color: C.inkSoft }}>{DEVELOPER.role}</div>
                        </div>
                      </div>
                      <p style={{ fontSize: 13 }} className="mt-2 mb-1.5">{DEVELOPER.bio}</p>
                      <p style={{ fontSize: 13, color: C.inkSoft }}>{DEVELOPER.story}</p>
                      <div className="flex flex-wrap gap-2 mt-3">
                        <a
                          href={`mailto:${DEVELOPER.email}`}
                          style={{ fontSize: 12, color: C.slate, textDecoration: 'none', border: `1px solid ${C.panelBorder}`, borderRadius: 6, padding: '3px 8px' }}
                        >
                          {DEVELOPER.email}
                        </a>
                        {DEVELOPER.socials.map((s) => (
                          <a
                            key={s.label}
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: 12, color: C.slate, textDecoration: 'none', border: `1px solid ${C.panelBorder}`, borderRadius: 6, padding: '3px 8px' }}
                          >
                            {s.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => { setShowAckDropdown((v) => !v); setShowAboutDropdown(false); }}
                  title="Acknowledgements"
                  style={{
                    background: 'transparent', border: `1px solid ${showAckDropdown ? C.ochre : C.panelBorder}`,
                    borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
                  }}
                >
                  <Heart size={12} color={C.inkSoft} />
                </button>
                {showAckDropdown && (
                  <>
                    <div onClick={() => setShowAckDropdown(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                    <div
                      style={{
                        position: 'absolute', top: '100%', left: 0, marginTop: 8, width: 280, maxWidth: '85vw',
                        background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 12,
                        boxShadow: '0 10px 30px rgba(16,24,40,0.12)', zIndex: 41, padding: 16,
                      }}
                    >
                      <div style={{ ...display, fontSize: 14, color: C.ink }} className="mb-2">Acknowledgements</div>
                      <div className="flex flex-col gap-1.5">
                        {ACKNOWLEDGEMENTS.map((line, i) => (
                          <p key={i} style={{ fontSize: 12.5, color: C.inkSoft }}>{line}</p>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            {premiumUnlocked ? (
              <span
                style={{
                  ...mono, fontSize: 10, letterSpacing: '0.05em', padding: '2px 8px', borderRadius: 999,
                  background: C.mossSoft, color: C.moss, marginBottom: 4, display: 'inline-block',
                }}
                className="uppercase"
              >
                Premium
              </span>
            ) : status === 'ready' ? (
              <button
                onClick={() => document.getElementById('paywall')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                style={{
                  ...mono, fontSize: 10, letterSpacing: '0.05em', padding: '2px 8px', borderRadius: 999,
                  background: C.slateSoft, color: C.slate, marginBottom: 4, border: 'none', cursor: 'pointer',
                }}
                className="uppercase"
                title="Jump to upgrade options"
              >
                Free plan — tap to upgrade
              </button>
            ) : (
              <span
                style={{
                  ...mono, fontSize: 10, letterSpacing: '0.05em', padding: '2px 8px', borderRadius: 999,
                  background: C.slateSoft, color: C.slate, marginBottom: 4, display: 'inline-block',
                }}
                className="uppercase"
              >
                Free plan
              </span>
            )}
            <h1 style={{ ...display, fontSize: 34, color: C.ink, lineHeight: 1.1 }}>{APP_NAME}</h1>
            <p style={{ color: C.inkSoft, fontSize: 15 }} className="mt-1 max-w-md">
              Run your own review before your supervisor does — checked against UMaT's official 2011 thesis format guide.
            </p>
          </div>
          {status === 'ready' && (
            <button
              onClick={reset}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm shrink-0"
              style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, color: C.inkSoft, cursor: 'pointer' }}
            >
              <RotateCcw size={14} /> New document
            </button>
          )}
        </div>

        {/* Upload zone */}
        {status !== 'ready' && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            style={{
              border: `2px dashed ${dragOver ? C.ochre : C.panelBorder}`,
              background: dragOver ? C.ochreSoft : C.panel,
              borderRadius: 16,
              cursor: 'pointer',
            }}
            className="flex flex-col items-center justify-center text-center px-8 py-16 transition-colors"
          >
            <input
              ref={inputRef}
              type="file"
              accept=".docx"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            {status === 'parsing' ? (
              <>
                <Loader2 size={32} color={C.ochre} className="animate-spin mb-3" />
                <div style={{ ...display, fontSize: 20 }}>Reading {fileName}…</div>
                <div style={{ color: C.inkSoft, fontSize: 13 }} className="mt-1">Parsing structure, figures, and references</div>
              </>
            ) : (
              <>
                <UploadCloud size={32} color={C.ochre} className="mb-3" />
                <div style={{ ...display, fontSize: 20 }}>Drop your thesis .docx here</div>
                <div style={{ color: C.inkSoft, fontSize: 13 }} className="mt-1">or click to browse — nothing leaves your session except a short writing sample sent for review</div>
              </>
            )}
            {status === 'error' && (
              <div style={{ color: C.rust, fontSize: 13 }} className="mt-4 flex items-center gap-1.5">
                <XCircle size={14} /> {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Results */}
        {status === 'ready' && structure && (
          <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-6">
            {/* Core sample sidebar */}
            <div>
              <div style={{ ...mono, color: C.inkSoft, fontSize: 11, letterSpacing: '0.06em' }} className="uppercase mb-2">Core sample</div>
              <div style={{ border: `1px solid ${C.panelBorder}`, borderRadius: 10, overflow: 'hidden' }}>
                {structure.chapters.length === 0 && (
                  <div style={{ color: C.inkSoft, fontSize: 12 }} className="p-3">
                    No Heading&nbsp;1 styles detected — use Word's built-in heading styles for chapter titles so the checker can find them.
                  </div>
                )}
                {structure.chapters.map((c, i) => {
                  const isExpected = EXPECTED_SECTIONS.some((s) => s.aliases.some((a) => c.title.toLowerCase().includes(a)));
                  const height = Math.max(28, Math.round((c.words / maxWords) * 90));
                  const bg = isExpected ? C.mossSoft : C.ochreSoft;
                  const border = isExpected ? C.moss : C.ochre;
                  return (
                    <div
                      key={i}
                      className="strata px-2.5 py-1.5"
                      style={{
                        height,
                        background: bg,
                        borderTop: i === 0 ? 'none' : `1px solid ${C.panelBorder}`,
                        borderLeft: `4px solid ${border}`,
                        display: 'flex', flexDirection: 'column', justifyContent: 'center',
                      }}
                      title={`${c.title} — ${c.words} words`}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: C.ink, lineHeight: 1.2 }} className="truncate">{c.title}</div>
                      <div style={{ ...mono, fontSize: 10, color: C.inkSoft }}>{c.words}w</div>
                    </div>
                  );
                })}
              </div>
              <div style={{ color: C.inkSoft, fontSize: 11 }} className="mt-2 leading-snug">
                Layer height ≈ chapter length. Green matches an expected UMaT section; amber is an unmatched or extra heading.
              </div>
            </div>

            {/* Main content */}
            <div className="flex flex-col gap-5">
              {issuedCode && (
                <div style={{ background: C.mossSoft, border: `1px solid ${C.moss}`, borderRadius: 12 }} className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: C.ink }} className="mb-1">
                      {issuedCode.code ? "Payment successful — here's your code" : 'Subscription active'}
                    </div>
                    {issuedCode.code && (
                      <div style={{ ...mono, fontSize: 18, color: C.moss, letterSpacing: '0.05em' }} className="mb-1">{issuedCode.code}</div>
                    )}
                    <div style={{ fontSize: 12, color: C.inkSoft }}>
                      {issuedCode.code
                        ? `Good for ${issuedCode.reviews} full review${issuedCode.reviews === 1 ? '' : 's'}. Save this — you can also enter it on another device to unlock there.`
                        : `You have ${issuedCode.reviews} full reviews available this billing period.`}
                    </div>
                  </div>
                  <button
                    onClick={() => setIssuedCode(null)}
                    style={{ background: 'transparent', border: 'none', color: C.inkSoft, cursor: 'pointer', fontSize: 18, lineHeight: 1 }}
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Hero readiness */}
              <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 14 }} className="p-6">
                <div className="flex items-center gap-6 flex-wrap">
                  <div>
                    <div style={{ ...mono, color: C.inkSoft, fontSize: 11, letterSpacing: '0.06em' }} className="uppercase">
                      {premiumUnlocked ? 'Readiness' : 'Structure Readiness'}
                    </div>
                    <div style={{ ...display, fontSize: 48, color: readiness >= 75 ? C.moss : readiness >= 50 ? C.ochre : C.rust, lineHeight: 1 }}>
                      {readiness}<span style={{ fontSize: 20 }}>/100</span>
                    </div>
                  </div>
                  <div className="flex gap-3 flex-wrap flex-1">
                    <StatCard label="Sections found" value={`${sectionsFound}/${sectionsTotal}`} tone={sectionsFound === sectionsTotal ? 'good' : 'warn'} />
                    <StatCard label="Structural flags" value={structureFlags} tone={structureFlags === 0 ? 'good' : structureFlags > 3 ? 'bad' : 'warn'} />
                    <StatCard label="Reference entries" value={premiumUnlocked ? structure.references.entryCount : '🔒'} tone={premiumUnlocked ? (structure.references.entryCount > 0 ? 'good' : 'bad') : 'neutral'} />
                    <StatCard
                      label="Writing score"
                      value={!premiumUnlocked ? '🔒' : aiStatus === 'done' ? `${aiReport.score}/10` : aiStatus === 'loading' ? '…' : '—'}
                      tone={!premiumUnlocked ? 'neutral' : aiStatus === 'done' ? (aiReport.score >= 7 ? 'good' : aiReport.score >= 5 ? 'warn' : 'bad') : 'neutral'}
                    />
                  </div>
                </div>
              </div>

              {!premiumUnlocked && (
                <Paywall
                  codeInput={codeInput}
                  setCodeInput={setCodeInput}
                  onRedeem={handleRedeem}
                  redeemStatus={redeemStatus}
                  email={subscribeEmail}
                  setEmail={setSubscribeEmail}
                  purchaseType={purchaseType}
                  setPurchaseType={setPurchaseType}
                  onSubscribe={handleSubscribe}
                  subscribeStatus={subscribeStatus}
                  subscribeError={subscribeError}
                />
              )}

              {/* Structure */}
              <Section title="Structure" icon={<img src={logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain', borderRadius: 4 }} />}>
                <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-3">Checked against the UMaT format guide (Tarkwa, rev. 2011), Section 2.1–2.2.</div>
                <div className="flex flex-col gap-2">
                  {structure.sectionResults.map((s) => {
                    const missingOptional = !s.found && !s.required;
                    return (
                      <div key={s.key} className="flex items-center gap-2 text-sm">
                        {s.found ? (
                          <CheckCircle2 size={16} color={C.moss} />
                        ) : s.required ? (
                          <XCircle size={16} color={C.rust} />
                        ) : (
                          <span style={{ width: 16, textAlign: 'center', color: C.inkSoft }}>–</span>
                        )}
                        <span style={{ fontWeight: 500 }}>{s.label}</span>
                        {s.found ? (
                          <span style={{ color: C.inkSoft }}>— found as "{s.matchedTitle}" ({s.words} words)</span>
                        ) : missingOptional ? (
                          <span style={{ color: C.inkSoft }}>— optional, not found</span>
                        ) : (
                          <span style={{ color: C.rust }}>— not found</span>
                        )}
                      </div>
                    );
                  })}
                  {structure.abstractCheck && (structure.abstractCheck.overStandard) && (
                    <div className="flex items-start gap-2 text-sm mt-1">
                      <AlertTriangle size={15} color={structure.abstractCheck.overDoctorate ? C.rust : C.ochre} className="mt-0.5 shrink-0" />
                      <span>
                        Abstract is {structure.abstractCheck.words} words — the guide caps it at {ABSTRACT_LIMIT_STANDARD} words for a project report/MSc/MPhil ({ABSTRACT_LIMIT_DOCTORATE} for a PhD).
                      </span>
                    </div>
                  )}
                  {structure.hierarchyIssues.length > 0 && (
                    <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: C.inkSoft }} className="uppercase mb-1.5">Heading hierarchy</div>
                      {structure.hierarchyIssues.map((h, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm mb-1">
                          <AlertTriangle size={15} color={C.ochre} className="mt-0.5 shrink-0" />
                          <span>{h}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Section>

              {/* Figures & tables */}
              <Section title="Figures & Tables" icon={<FileText size={18} color={C.ochre} />}>
                {!premiumUnlocked ? (
                  <LockedTeaser description="Checks whether every figure and table is captioned and referenced in the text, per UMaT's numbering rules." />
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-4 text-sm mb-3">
                      <div><span style={{ color: C.inkSoft }}>Distinct figures found:</span> <strong>{structure.figures.total}</strong></div>
                      <div><span style={{ color: C.inkSoft }}>Distinct tables found:</span> <strong>{structure.tables.total}</strong></div>
                    </div>
                    {structure.figures.singleMention.length > 0 && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <AlertTriangle size={15} color={C.ochre} className="mt-0.5 shrink-0" />
                        <span>Figure(s) {structure.figures.singleMention.join(', ')} appear only once — likely missing either an in-text reference or the caption.</span>
                      </div>
                    )}
                    {structure.tables.singleMention.length > 0 && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <AlertTriangle size={15} color={C.ochre} className="mt-0.5 shrink-0" />
                        <span>Table(s) {structure.tables.singleMention.join(', ')} appear only once — likely missing either an in-text reference or the caption.</span>
                      </div>
                    )}
                    {structure.figures.singleMention.length === 0 && structure.tables.singleMention.length === 0 && (
                      <div className="flex items-center gap-2 text-sm"><CheckCircle2 size={16} color={C.moss} /> Every figure and table found appears more than once (caption + reference).</div>
                    )}
                  </>
                )}
              </Section>

              {/* References */}
              <Section title="References" icon={<FileText size={18} color={C.ochre} />}>
                {!premiumUnlocked ? (
                  <LockedTeaser description="Cross-checks in-text citations against your reference list and verifies UMaT's required Harvard style." />
                ) : (
                  <>
                    <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-3">UMaT requires the Harvard system — (Surname, Year) in text — and a single References list; a separate Bibliography is not permitted.</div>
                    <div className="grid grid-cols-2 gap-4 text-sm mb-3">
                      <div><span style={{ color: C.inkSoft }}>Reference list entries:</span> <strong>{structure.references.entryCount}</strong></div>
                      <div><span style={{ color: C.inkSoft }}>In-text citations:</span> <strong>{structure.references.authorYearCount + structure.references.numericCount}</strong></div>
                    </div>
                    {structure.references.entryCount === 0 && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <XCircle size={15} color={C.rust} className="mt-0.5 shrink-0" />
                        <span>No References heading detected, or the list is empty.</span>
                      </div>
                    )}
                    {structure.references.bibliographyViolation && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <XCircle size={15} color={C.rust} className="mt-0.5 shrink-0" />
                        <span>A separate "Bibliography" heading was found — the UMaT guide says bibliography is not to be used; merge everything into a single References list.</span>
                      </div>
                    )}
                    {structure.references.notHarvardStyle && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <AlertTriangle size={15} color={C.ochre} className="mt-0.5 shrink-0" />
                        <span>Numbered [n]-style citations outnumber (Author, Year) ones — UMaT requires the Harvard (Author, Year) system throughout.</span>
                      </div>
                    )}
                    {structure.references.unmatchedCitations > 0 && (
                      <div className="flex items-start gap-2 text-sm mb-1.5">
                        <AlertTriangle size={15} color={C.ochre} className="mt-0.5 shrink-0" />
                        <span>{structure.references.unmatchedCitations} in-text (Author, Year) citation(s) don’t obviously match a surname in your reference list — worth a manual check.</span>
                      </div>
                    )}
                    {structure.references.entryCount > 0 && !structure.references.bibliographyViolation && !structure.references.notHarvardStyle && structure.references.unmatchedCitations === 0 && (
                      <div className="flex items-center gap-2 text-sm"><CheckCircle2 size={16} color={C.moss} /> Harvard-style citations look consistent and matched against your reference list.</div>
                    )}
                  </>
                )}
              </Section>

              {/* Writing quality (AI) */}
              <Section title="Writing Quality" icon={<Sparkles size={18} color={C.ochre} />}>
                {!premiumUnlocked ? (
                  <LockedTeaser description="A full read-through of your entire thesis for grammar, clarity, tone, and citation-style issues — scored out of 10, with problems highlighted right in your own text." />
                ) : (
                  <>
                    {aiStatus === 'loading' && (
                      <div className="flex items-center gap-2 text-sm" style={{ color: C.inkSoft }}>
                        <Loader2 size={16} className="animate-spin" /> Reading through the whole document — this is thorough, so it can take a minute or two…
                      </div>
                    )}
                    {aiStatus === 'error' && (
                      <div className="flex items-center gap-2 text-sm" style={{ color: C.rust }}>
                        <XCircle size={16} /> Couldn’t complete the writing review. Structural checks above are still valid.
                      </div>
                    )}
                    {aiStatus === 'limit_reached' && (
                      <div style={{ background: C.ochreSoft, border: `1px solid ${C.ochre}`, borderRadius: 10 }} className="p-3 flex items-start gap-2 text-sm">
                        <AlertTriangle size={16} color={C.ochre} className="mt-0.5 shrink-0" />
                        <span>
                          You’ve used all {reviewLimitInfo?.limit} full reviews included in your current plan for this billing period.
                          {' '}It renews when your subscription renews. Structural, Figures &amp; Tables, and References checks are still available.
                        </span>
                      </div>
                    )}
                    {aiStatus === 'done' && aiReport && (
                      <div className="flex flex-col gap-3">
                        {reviewLimitInfo && (
                          <div style={{ fontSize: 11, color: C.inkSoft }}>
                            {reviewLimitInfo.remaining} of {reviewLimitInfo.limit} full reviews left this billing period.
                          </div>
                        )}
                        <p style={{ fontSize: 14 }}>{aiReport.summary}</p>
                        <p style={{ fontSize: 13, color: C.inkSoft }}>{aiReport.citationStyleNote}</p>
                        <DocumentReader rawText={rawText} issues={aiReport.issues} />
                      </div>
                    )}
                  </>
                )}
              </Section>

              <div style={{ color: C.inkSoft, fontSize: 12 }} className="text-center pb-4">
                Heuristic checks — use judgment. Not a substitute for your supervisor’s review.
              </div>
            </div>
          </div>
        )}

        {/* FAQ — always visible. Edit FAQ_ITEMS near the top of this file. */}
        <div style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 14 }} className="p-6 mt-10">
          <div className="flex items-center gap-2 mb-4">
            <HelpCircle size={18} color={C.ochre} />
            <span style={{ ...display, fontSize: 18, color: C.ink }}>Frequently Asked Questions</span>
          </div>
          <div className="flex flex-col gap-4">
            {FAQ_ITEMS.map((item, i) => (
              <div key={i}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.ink }} className="mb-1">{item.q}</div>
                <div style={{ fontSize: 13, color: C.inkSoft }}>{item.a}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Feedback — a genuine channel for people to reach out, always visible */}
        <FeedbackForm />

        <div className="text-center pt-6">
          <button
            onClick={() => setShowAdmin(true)}
            style={{ background: 'transparent', border: `1px solid ${C.panelBorder}`, color: C.inkSoft, fontSize: 12, cursor: 'pointer', padding: '4px 10px', borderRadius: 6 }}
          >
            admin
          </button>
        </div>
      </div>

      {showAdmin && (
        <div
          onClick={() => setShowAdmin(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(30,26,20,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: C.panel, border: `1px solid ${C.panelBorder}`, borderRadius: 14, padding: 24, width: 360, maxWidth: '100%' }}
          >
            {!adminUnlocked ? (
              <>
                <div style={{ ...display, fontSize: 18 }} className="mb-3">Admin</div>
                <input
                  type="password"
                  value={adminPassInput}
                  onChange={(e) => setAdminPassInput(e.target.value)}
                  placeholder="Passphrase"
                  style={{ width: '100%', border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: '9px 10px', fontSize: 13, marginBottom: 10, background: C.bg }}
                />
                <button
                  onClick={checkAdmin}
                  className="px-3 py-2 rounded-lg text-sm w-full"
                  style={{ background: C.ochre, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                >
                  Enter
                </button>
                {adminMessage && <div style={{ color: C.rust, fontSize: 12 }} className="mt-2">{adminMessage}</div>}
              </>
            ) : (
              <>
                <div style={{ ...display, fontSize: 18 }} className="mb-1">Manage access codes</div>
                <div style={{ fontSize: 12, color: C.inkSoft }} className="mb-3">
                  {adminAvailableCount === null ? '…' : adminAvailableCount} unused code{adminAvailableCount === 1 ? '' : 's'} in the pool.
                </div>
                <textarea
                  value={adminCodesText}
                  onChange={(e) => setAdminCodesText(e.target.value)}
                  rows={5}
                  placeholder="One code per line"
                  style={{ width: '100%', border: `1px solid ${C.panelBorder}`, borderRadius: 8, padding: 8, fontSize: 13, marginBottom: 8, background: C.bg, ...mono }}
                />
                <div className="flex gap-2 mb-2">
                  <button
                    onClick={() => generateCodes(10, 1)}
                    className="px-3 py-2 rounded-lg text-sm flex-1"
                    style={{ background: 'transparent', border: `1px solid ${C.panelBorder}`, color: C.ink, cursor: 'pointer' }}
                  >
                    Generate 10 (1-review)
                  </button>
                  <button
                    onClick={() => generateCodes(10, 2)}
                    className="px-3 py-2 rounded-lg text-sm flex-1"
                    style={{ background: 'transparent', border: `1px solid ${C.panelBorder}`, color: C.ink, cursor: 'pointer' }}
                  >
                    Generate 10 (2-review)
                  </button>
                </div>
                <button
                  onClick={addCodes}
                  className="px-3 py-2 rounded-lg text-sm w-full mb-2"
                  style={{ background: C.ochre, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                >
                  Add to pool (as 2-review codes)
                </button>
                {adminMessage && <div style={{ fontSize: 12, color: C.inkSoft }}>{adminMessage}</div>}
                <div style={{ fontSize: 11, color: C.inkSoft }} className="mt-3 mb-4 leading-snug">
                  Give each generated code to one student after you confirm their payment (e.g. direct MoMo transfer). Codes are single-use.
                </div>

                <div style={{ borderTop: `1px solid ${C.panelBorder}` }} className="pt-3">
                  <button
                    onClick={fetchAdminFeedback}
                    disabled={adminFeedbackLoading}
                    className="px-3 py-2 rounded-lg text-sm w-full"
                    style={{ background: 'transparent', border: `1px solid ${C.panelBorder}`, color: C.ink, cursor: 'pointer' }}
                  >
                    {adminFeedbackLoading ? 'Loading…' : adminFeedback === null ? 'View Feedback' : 'Refresh Feedback'}
                  </button>
                  {adminFeedback !== null && (
                    <div style={{ maxHeight: 220, overflowY: 'auto' }} className="mt-2 flex flex-col gap-2">
                      {adminFeedback.length === 0 ? (
                        <div style={{ fontSize: 12, color: C.inkSoft }}>No feedback submitted yet.</div>
                      ) : (
                        adminFeedback.map((f) => (
                          <div key={f.id} style={{ background: C.bg, border: `1px solid ${C.line}`, borderRadius: 8 }} className="p-2">
                            <div style={{ fontSize: 11, color: C.inkSoft }} className="mb-1">
                              {f.name || 'Anonymous'}{f.email ? ` · ${f.email}` : ''} · {new Date(f.created_at).toLocaleString()}
                            </div>
                            <div style={{ fontSize: 13, color: C.ink }}>{f.message}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
            <button
              onClick={() => setShowAdmin(false)}
              className="mt-4 text-sm w-full text-center"
              style={{ background: 'transparent', border: 'none', color: C.inkSoft, cursor: 'pointer' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
