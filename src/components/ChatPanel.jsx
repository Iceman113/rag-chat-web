import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Box, Paper, TextField, IconButton, Typography, Stack, Chip, Divider, CircularProgress, Tooltip, Alert,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';

import { streamChat, clearChatHistory, getChatHistory, submitFeedback } from '../api/chatApi.js';
import { DEFAULT_LANGUAGE } from '../api/config.js';
import {
  MAX_FILES, MAX_FILE_BYTES, validateFile, extractText, composeMessage,
} from '../utils/fileText.js';
import SourceList from './SourceList.jsx';
import ClarifyCard from './ClarifyCard.jsx';
import FeedbackBar from './FeedbackBar.jsx';
import LabConfirmCard from './LabConfirmCard.jsx';
import { LAB_ENABLED, extractLab, getLabContext } from '../api/labApi.js';
import { clarify, CLARIFY_ENABLED } from '../api/clarifyApi.js';
import { checkSources } from '../api/adminApi.js';
import { resolveNamespace } from '../api/config.js';
import { CITATION_CHECK_ENABLED, checkCitations } from '../api/citationApi.js';
import CitedMarkdown, { CitationSummary } from './CitedMarkdown.jsx';
import { AsOfBanner, AsOfChip, AsOfPicker } from './AsOfBits.jsx';

const humanSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Map stored ChatHistoryItem[] → our message shape. Assistant `content` is a compact JSON
// string (response/tool_name); its sources/related live in `metadata`.
function historyToMessages(items) {
  const out = [];
  for (const it of items || []) {
    if (it.role === 'user') {
      // The engine stores the whole prompt envelope: {user_context, user_facts, user_question}.
      // Show only the question; fall back to raw content if it was plain text.
      let text = it.content;
      try {
        const c = JSON.parse(it.content);
        if (c && typeof c === 'object' && typeof c.user_question === 'string') text = c.user_question;
      } catch {
        /* content was plain text */
      }
      out.push({ role: 'user', text });
    } else {
      let text = it.content;
      let toolName;
      try {
        const c = JSON.parse(it.content);
        text = c.response ?? it.content;
        toolName = c.tool_name;
      } catch {
        /* content was plain text */
      }
      const md = it.metadata || {};
      out.push({
        role: 'assistant',
        text,
        sources: md.source_nodes || [],
        related: md.related_questions || [],
        toolName: toolName || md.tool_name,
        // saved sentence-level citation check (POST /citation-check with thread_id) → the markings come back
        citation: md.citation_check?.sentences ? md.citation_check : null,
      });
    }
  }
  return out;
}

let _msgSeq = 0;
const nextId = () => `m${Date.now()}-${(_msgSeq += 1)}`;

// Attachments as one text block for the clarification step (same delimiter style as composeMessage).
const attachmentsBlock = (files) => files.map((a) => `### ${a.name}\n${a.text}`).join('\n\n').slice(0, 60000);

// The last turns of the visible conversation, for the clarification step's context.
const historyForClarify = (messages) => messages
  .filter((m) => !m.kind && !m.error && m.text && !m.streaming)
  .slice(-6)
  .map((m) => ({ role: m.role, content: m.text.slice(0, 1500) }));

// Reveals `text` progressively (typewriter) and renders the revealed part as markdown. The
// backend streams a fast plain-text preview (deltas) and then sends the final answer as one
// blob; this component smooths BOTH — it always types out toward the current target text, so
// the final answer writes itself out instead of popping in. `onReveal` lets the parent keep the
// view scrolled to the bottom while typing.
function TypewriterMarkdown({ text = '', onReveal, finished = false, onDone }) {
  const [shown, setShown] = useState('');
  // Fully typed out and nothing more is coming: the parent can switch to the static (citation-marked) view.
  useEffect(() => {
    if (finished && text && shown.length >= text.length) onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, shown, text]);
  useEffect(() => {
    // New/shorter target (e.g. a reset) → snap to it, don't "untype".
    if (text.length <= shown.length) {
      setShown(text);
      return undefined;
    }
    let cancelled = false;
    let raf;
    let len = shown.length;
    const tick = () => {
      if (cancelled) return;
      const remaining = text.length - len;
      // Ease-out: reveal faster when far behind (catching up to fast deltas), gently otherwise.
      len += Math.min(10, Math.max(1, Math.ceil(remaining / 20)));
      setShown(text.slice(0, len));
      onReveal?.();
      // Stop once caught up (a new target text restarts the effect) — a loop that kept running
      // here used to pin the chat to the bottom so it could not be scrolled up.
      if (len < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return <ReactMarkdown>{shown}</ReactMarkdown>;
}

/** Did the fast draft say something noticeably different from the final answer? (word-set overlap below 60 %) */
function textsDiffer(a, b) {
  const words = (s) => new Set(String(s).toLowerCase().split(/[^\p{L}\d]+/u).filter((w) => w.length > 3));
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return A.size !== B.size;
  let common = 0;
  for (const w of A) if (B.has(w)) common += 1;
  return common / Math.max(A.size, B.size) < 0.6;
}

// One chat turn: { role: 'user'|'assistant', text, sources?, related?, toolName?, error?, fresh? }
export default function ChatPanel({ threadId = 'default', onSelectSource, selectedKey, onThreadActivity, onOpenLab, onLabSaved }) {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  // Attachments: [{ id, name, size, status: 'extracting'|'ready'|'error', text?, error? }]
  const [attachments, setAttachments] = useState([]);
  // An open clarification card: { cardId, text, label, files, qa, questions, round, maxRounds }. While it is open the
  // original message waits; the answers are appended to it before it goes to the chat engine.
  const [pending, setPending] = useState(null);
  // Lab values found in the attachments wait for Save / Don't save BEFORE the assistant continues (so the clarifying
  // questions and the answer already see the saved results): { ctx, history, open: Set<cardId> }.
  const labGateRef = useRef(null);
  // "as of" date of the next questions (date picker); '' = automatic (a dated validity question is detected by the service)
  const [asOf, setAsOf] = useState('');
  const [labWaiting, setLabWaiting] = useState(false);
  const listRef = useRef(null);
  const abortRef = useRef(null);
  const fileInputRef = useRef(null);

  // Source freshness: every finished answer's sources are checked once against the change monitor
  // (admin backend). A source whose cited text is no longer in the current version gets a warning.
  const checkedRef = useRef(new WeakSet());
  useEffect(() => {
    for (const m of messages) {
      // an "as of" answer cites older wordings on purpose — they are not "stale"
      if (m.role !== 'assistant' || m.streaming || m.sourceCheck || m.asOfInfo || !m.sources?.length || checkedRef.current.has(m.sources)) continue;
      // keyed by the sources array: it survives the message object being re-created by later updates
      checkedRef.current.add(m.sources);
      const seen = new Set();
      const payload = [];
      for (const src of m.sources) {
        const namespace = resolveNamespace(src.namespace, m.toolName);
        const key = `${src.url}|${(src.node_text || '').slice(0, 80)}`;
        if (!namespace || !src.url || !src.node_text || seen.has(key)) continue;
        seen.add(key);
        payload.push({ namespace, url: src.url, nodeText: src.node_text });
      }
      if (!payload.length) continue;
      checkSources(payload)
        .then((res) => {
          const byUrl = {};
          for (const r of res?.results || []) {
            if (!byUrl[r.url] || r.status === 'changed') byUrl[r.url] = r;
          }
          const changed = Object.values(byUrl).filter((r) => r.status === 'changed');
          setMessages((prev) => prev.map((x) => (x.sources === m.sources ? { ...x, sourceCheck: { byUrl, changed } } : x)));
        })
        .catch(() => { /* the change monitor is optional: no warning without it */ });
    }
  }, [messages]);

  // Follow the conversation only while the user is at the bottom: scrolling up to re-read stops the
  // auto-scroll, scrolling back down (or sending a new message / opening a thread) resumes it.
  const stickRef = useRef(true);
  const contentRef = useRef(null);
  const onListScroll = useCallback(() => {
    const el = listRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  }, []);
  const scrollToEnd = useCallback((force = false) => {
    const el = listRef.current;
    if (!el) return;
    if (force === true) stickRef.current = true;
    if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    scrollToEnd();
  }, [messages, scrollToEnd]);

  // Content that grows after render (markdown, source lists, cards, a loaded thread) keeps the end in view.
  useEffect(() => {
    const el = contentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => scrollToEnd());
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollToEnd]);

  const removeAttachment = (id) => setAttachments((p) => p.filter((a) => a.id !== id));

  // Validate picked files against the limits, then extract their text asynchronously.
  const onFilesSelected = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!picked.length) return;
    const additions = [];
    for (const file of picked) {
      if (attachments.length + additions.length >= MAX_FILES) break;
      if ([...attachments, ...additions].some((a) => a.name === file.name && a.size === file.size)) continue;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const v = validateFile(file);
      if (!v.ok) {
        additions.push({ id, name: file.name, size: file.size, status: 'error', error: v.reason });
      } else {
        additions.push({ id, name: file.name, size: file.size, status: 'extracting' });
        extractText(file)
          .then((text) => setAttachments((p) => p.map((a) => (a.id === id ? { ...a, status: 'ready', text } : a))))
          .catch(() => setAttachments((p) => p.map((a) => (a.id === id ? { ...a, status: 'error', error: 'extract' } : a))));
      }
    }
    if (additions.length) setAttachments((p) => [...p, ...additions]);
  };

  // Load the selected thread's history (reset messages + attachments on thread switch).
  useEffect(() => {
    let cancelled = false;
    stickRef.current = true;
    setMessages([]);
    setAttachments([]);
    setPending(null);
    labGateRef.current = null;
    setLabWaiting(false);
    setLoadingHistory(true);
    getChatHistory(threadId)
      .then((items) => {
        if (!cancelled && items?.length) setMessages(historyToMessages(items));
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingHistory(false);
        requestAnimationFrame(() => scrollToEnd(true));
      });
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  const updateLast = (patch) =>
    setMessages((m) => {
      const copy = [...m];
      const i = copy.length - 1;
      copy[i] = { ...copy[i], ...(typeof patch === 'function' ? patch(copy[i]) : patch) };
      return copy;
    });
  const updateById = (id, patch) => setMessages((m) => m.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  // The message the chat engine receives: the question + the answers to the clarifying questions + the attachments.
  const enrich = (text, qa) => {
    const answered = qa.filter((x) => !x.skipped && x.answer);
    if (!answered.length) return text;
    const lines = answered.map((x) => `- ${x.question} → ${x.answer}`).join('\n');
    return `${text}\n\n${t('clarify.contextHeader')}\n${lines}`;
  };

  // Stream the answer of the chat engine into the last (placeholder) assistant bubble.
  const answer = async (ctx) => {
    let composed = composeMessage(enrich(ctx.text, ctx.qa), ctx.files);
    // A stable handle on this answer's bubble for the citation check that arrives after the stream.
    const answerKey = nextId();
    updateLast({ answerKey });
    const patchAnswer = (patch) => setMessages((ms) => ms.map((x) => (x.answerKey === answerKey ? { ...x, ...patch } : x)));
    // The user's own earlier lab results that matter for this message (trend-aware answer); never blocks for long.
    let labTests = [];
    if (LAB_ENABLED) {
      const lab = await getLabContext({
        text: `${ctx.text}\n${ctx.files.length ? attachmentsBlock(ctx.files) : ''}`,
        language: (i18n.language || DEFAULT_LANGUAGE).slice(0, 2),
      });
      if (lab.text) {
        composed = `${composed}\n\n${lab.text}`;
        labTests = lab.tests || [];
        updateLast({ labTests });
      }
    }
    const controller = new AbortController();
    abortRef.current = controller;
    let finalResp = null;
    try {
      finalResp = await streamChat(
        {
          message: composed,
          threadId,
          language: i18n.language || DEFAULT_LANGUAGE,
          useCache: !ctx.files.length && !ctx.qa.some((x) => !x.skipped && x.answer) && !labTests.length,
          asOf: ctx.asOf || null,
        },
        {
          signal: controller.signal,
          // The deltas come from a fast model WITHOUT the knowledge base: shown as a draft until the final answer arrives.
          onDelta: (chunk) => updateLast((prev) => ({ text: (prev.text || '') + chunk, checking: false, preview: true })),
          onFinal: (resp) =>
            updateLast((prev) => ({
              text: resp.response || '',
              preview: false,
              // the draft said something noticeably different → tell the user the answer was updated from the sources
              replacedPreview: Boolean(prev.preview && prev.text && textsDiffer(prev.text, resp.response || '')),
              sources: resp.metadata || [],
              related: resp.related_questions || [],
              toolName: resp.tool_name,
              asOfInfo: resp.as_of || null,
              askCtx: ctx,
              // for the thumbs up/down: the plain question (not the attachment/clarification-enriched prompt)
              rating: { question: ctx.label, ragResponse: resp.rag_response, toolReason: resp.tool_reason },
              streaming: false,
              checking: false,
            })),
          onError: (e) =>
            updateLast({ error: `${e.error_code || ''} ${e.message || ''}`.trim(), streaming: false, checking: false }),
        },
      );
      // No client-side persistence: the streamed /chat engine already writes the turn to the
      // same RedisChatStore key GET /chat-history reads (keyed by user_id + thread_id).

      // Sentence-level citation check of a knowledge-base answer — after the answer is shown, never blocking it.
      const cited = (finalResp?.metadata || []).filter((s) => s.node_text);
      if (CITATION_CHECK_ENABLED && finalResp?.rag_response && finalResp.response && cited.length) {
        patchAnswer({ citePending: true });
        checkCitations({
          answer: finalResp.response,
          sources: finalResp.metadata,
          language: (i18n.language || DEFAULT_LANGUAGE).slice(0, 2),
          threadId, // the service saves the result on this answer → restored from GET /chat-history after a reload
        }).then((res) => patchAnswer({ citePending: false, citation: res }));
      }
    } catch (e) {
      updateLast({ error: e.message, streaming: false, checking: false });
    } finally {
      updateLast({ streaming: false, checking: false });
      setBusy(false);
      abortRef.current = null;
      onThreadActivity?.(); // refresh the thread list (a new thread appears after its first message)
    }
  };

  // Ask the clarification step first; it either opens a question card or lets the chat answer.
  // `history` is the conversation BEFORE this message (state updates are async, so it is passed in).
  const clarifyOrAnswer = async (ctx, history) => {
    setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: '', streaming: true, fresh: true, checking: CLARIFY_ENABLED }]);
    if (CLARIFY_ENABLED) {
      const res = await clarify({
        message: ctx.label,
        attachmentsText: ctx.files.length ? attachmentsBlock(ctx.files) : null,
        attachmentNames: ctx.files.map((a) => a.name),
        history,
        answers: ctx.qa,
        round: ctx.round,
        language: (i18n.language || DEFAULT_LANGUAGE).slice(0, 2),
      });
      if (res?.needs_clarification && res.questions?.length) {
        const cardId = nextId();
        updateLast({
          id: cardId,
          kind: 'clarify',
          questions: res.questions,
          reasoning: res.reasoning,
          round: res.round,
          maxRounds: res.max_rounds,
          status: 'open',
          streaming: false,
          fresh: false,
          checking: false,
        });
        setPending({ ...ctx, cardId, history, questions: res.questions, round: res.round });
        setBusy(false);
        return;
      }
    }
    updateLast({ checking: false });
    await answer(ctx);
  };

  // The user answered (or skipped) the open question card. `extra` is free text typed into the chat input meanwhile.
  const resolvePending = async (cardAnswers, { skip = false, extra = '' } = {}) => {
    const p = pending;
    if (!p || busy) return;
    setPending(null);
    const shown = Object.fromEntries(p.questions.map((q) => [q.id, (cardAnswers[q.id] || '').trim()]));
    updateById(p.cardId, { status: skip ? 'skipped' : 'answered', answers: shown });
    const qa = [
      ...p.qa,
      ...p.questions.map((q) => ({ question: q.text, answer: shown[q.id] || null, skipped: !shown[q.id] })),
      ...(extra ? [{ question: t('clarify.extraNote'), answer: extra, skipped: false }] : []),
    ];
    if (extra) setMessages((m) => [...m, { id: nextId(), role: 'user', text: extra }]);
    setBusy(true);
    const ctx = { ...p, qa };
    if (skip) {
      setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: '', streaming: true, fresh: true }]);
      await answer(ctx);
    } else {
      await clarifyOrAnswer(ctx, p.history);
    }
  };

  const send = async () => {
    const text = input.trim();
    const readyFiles = attachments.filter((a) => a.status === 'ready');
    const extracting = attachments.some((a) => a.status === 'extracting');

    // A question card is open: what the user typed is a free-form answer to it.
    if (labWaiting) return; // first Save / Don't save the lab values

    if (pending) {
      if (!text || busy) return;
      setInput('');
      const card = messages.find((m) => m.id === pending.cardId);
      await resolvePending(card?.draft || {}, { extra: text });
      return;
    }

    if ((!text && !readyFiles.length) || busy || extracting) return;

    // What the bubble shows: the typed text + the attachment names as chips.
    const shownAttachments = readyFiles.map((a) => ({ name: a.name, size: a.size }));
    const label = text || `(${readyFiles.length} csatolt fájl)`;
    const history = historyForClarify(messages);

    setInput('');
    setAttachments([]);
    setBusy(true);
    const userMsgId = nextId();
    stickRef.current = true;
    setMessages((m) => [...m, { id: userMsgId, role: 'user', text: label, attachments: shownAttachments }]);

    const ctx = { text: text || '', label, files: readyFiles, qa: [], round: 0, asOf: asOf || null };

    // Step 1 — attached lab reports: read the values and let the user Save / Don't save them first. Only then does the
    // assistant continue (step 2: clarifying questions, step 3: answer), already knowing the saved results.
    if (LAB_ENABLED && readyFiles.length) {
      const checkId = nextId();
      setMessages((m) => [...m, { id: checkId, role: 'assistant', text: '', streaming: true, checkText: t('lab.checking') }]);
      const language = (i18n.language || DEFAULT_LANGUAGE).slice(0, 2);
      const drafts = await Promise.all(
        readyFiles.map((f) => extractLab({ text: f.text, fileName: f.name, language }).catch(() => null)), // no lab step if it fails
      );
      const cards = drafts
        .filter((d) => d?.is_lab_report && d.values?.length)
        .map((draft) => ({ id: nextId(), role: 'assistant', kind: 'lab', draft, status: 'open' }));
      setMessages((m) => [...m.filter((x) => x.id !== checkId), ...cards]);
      if (cards.length) {
        labGateRef.current = { ctx, history, open: new Set(cards.map((c) => c.id)) };
        setLabWaiting(true);
        setBusy(false);
        return;
      }
    }

    await clarifyOrAnswer(ctx, history);
  };

  // A lab card was saved or dismissed: when none is left open, the assistant continues with the original message.
  const labResolved = (cardId) => {
    const g = labGateRef.current;
    if (!g || !g.open.has(cardId)) return;
    g.open.delete(cardId);
    if (g.open.size) return;
    labGateRef.current = null;
    setLabWaiting(false);
    setBusy(true);
    clarifyOrAnswer(g.ctx, g.history);
  };

  // Re-ask an "as of" question (date found in the question) with the current law: as_of = 'none'.
  const askCurrentLaw = async (ctx) => {
    if (busy || pending || labWaiting) return;
    setBusy(true);
    stickRef.current = true;
    setMessages((m) => [...m, { id: nextId(), role: 'user', text: `${ctx.label}\n(${t('asOf.currentLaw')})` }]);
    setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: '', streaming: true, fresh: true }]);
    await answer({ ...ctx, asOf: 'none' });
  };

  // Open the document of sources[i] in the right panel (the same payload as a click in SourceList).
  const openSourceOf = (m, i) => {
    const sources = m.sources || [];
    const s = sources[i];
    if (!s) return;
    const key = s.url || s.title || s.node_id;
    const same = sources.filter((x) => (x.url || x.title || x.node_id) === key);
    onSelectSource?.({
      key,
      url: s.url,
      title: s.title || s.document_title || s.url || key,
      namespace: resolveNamespace(s.namespace, m.toolName),
      usedTexts: same.map((x) => x.node_text).filter(Boolean),
    });
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const clear = async () => {
    setMessages([]);
    setPending(null);
    await clearChatHistory(threadId);
    onThreadActivity?.();
  };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1.5, py: 1 }}>
        <Typography variant="subtitle1" fontWeight={600}>{t('appTitle')}</Typography>
        <Tooltip arrow title={t('chat.clear')}>
          <span>
            <IconButton size="small" onClick={clear} disabled={busy || !messages.length}>
              <DeleteSweepIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>
      <Divider />

      <Box ref={listRef} onScroll={onListScroll} sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
        {loadingHistory && (
          <Stack alignItems="center" spacing={1} sx={{ mt: 4 }}>
            <CircularProgress size={22} />
            <Typography variant="body2" color="text.secondary">{t('chat.loadingHistory')}</Typography>
          </Stack>
        )}
        {!loadingHistory && !messages.length && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
            {t('chat.emptyState')}
          </Typography>
        )}
        <Stack ref={contentRef} spacing={1.5}>
          {messages.map((m, idx) => (
            <Paper
              key={idx}
              elevation={0}
              sx={{
                p: 1.5,
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                // LexThemis: a bubble takes at most --lx-bubble-max of the column and marks its
                // origin by one squared BOTTOM corner (not by colour alone).
                maxWidth: m.kind === 'lab' ? '100%' : 'var(--lx-bubble-max)',
                width: m.kind === 'lab' && m.status === 'open' ? '100%' : undefined,
                bgcolor: m.role === 'user' ? 'primary.main' : 'var(--lx-surface-container-high)',
                color: m.role === 'user' ? 'primary.contrastText' : 'text.primary',
                border: m.role === 'user' ? 'none' : '1px solid',
                borderColor: 'divider',
                borderRadius: 'var(--lx-radius)',
                borderBottomRightRadius: m.role === 'user' ? '0.25rem' : 'var(--lx-radius)',
                borderBottomLeftRadius: m.role === 'assistant' ? '0.25rem' : 'var(--lx-radius)',
                boxShadow: 'none',
              }}
            >
              <Typography variant="caption" sx={{ opacity: 0.7 }}>
                {m.role === 'user' ? t('chat.you') : t('chat.assistant')}
              </Typography>
              {m.role === 'assistant' ? (
                <Box sx={{ '& p': { m: 0, mt: 0.5 }, '& ul': { my: 0.5, pl: 2.5 } }}>
                  {m.kind === 'lab' ? (
                    <LabConfirmCard
                      msg={m}
                      onDone={(patch) => {
                        updateById(m.id, patch);
                        if (patch.status === 'saved') onLabSaved?.();
                        labResolved(m.id);
                      }}
                      onOpenTimeline={onOpenLab}
                    />
                  ) : m.kind === 'clarify' ? (
                    <ClarifyCard
                      msg={m}
                      disabled={busy || pending?.cardId !== m.id}
                      onDraft={(draft) => updateById(m.id, { draft })}
                      onSubmit={(a) => resolvePending(a)}
                      onSkip={(a) => resolvePending(a, { skip: true })}
                    />
                  ) : m.error ? (
                    <Typography color="error" variant="body2">{t('chat.errorPrefix')}: {m.error}</Typography>
                  ) : m.text ? (
                    <>
                    {m.asOfInfo && !m.streaming && (
                      <AsOfBanner
                        info={m.asOfInfo}
                        onAskCurrent={m.asOfInfo.source === 'question' && m.askCtx && !busy ? () => askCurrentLaw(m.askCtx) : null}
                      />
                    )}
                    {m.fresh ? (
                      <Box sx={{ opacity: m.preview ? 0.6 : 1, transition: 'opacity .3s' }}>
                        {m.preview && (
                          <Chip size="small" variant="outlined" label={t('chat.previewChip')} sx={{ mb: 0.5, height: 20, fontSize: 11 }} />
                        )}
                        <TypewriterMarkdown
                          text={m.text}
                          onReveal={scrollToEnd}
                          finished={!m.streaming}
                          onDone={() => updateById(m.id, { fresh: false })}
                        />
                      </Box>
                    ) : m.citation ? (
                      <CitedMarkdown
                        text={m.text}
                        check={m.citation}
                        sources={m.sources || []}
                        onOpenSource={(i) => openSourceOf(m, i)}
                      />
                    ) : (
                      <ReactMarkdown>{m.text}</ReactMarkdown>
                    )}
                    </>
                  ) : (
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                      <CircularProgress size={14} />
                      <Typography variant="body2" color="text.secondary">{m.checkText || (m.checking ? t('clarify.checking') : t('chat.thinking'))}</Typography>
                    </Stack>
                  )}

                  {m.streaming && m.text && !m.error && (
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.25 }}>
                      <CircularProgress size={12} />
                      <Typography variant="caption" color="text.secondary">
                        {m.preview ? t('chat.previewNote') : t('chat.loadingSources')}
                      </Typography>
                    </Stack>
                  )}
                  {!m.streaming && m.replacedPreview && !m.error && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, fontStyle: 'italic' }}>
                      {t('chat.previewReplaced')}
                    </Typography>
                  )}

                  {!m.streaming && (m.citePending || m.citation) && <CitationSummary check={m.citation} pending={m.citePending} />}

                  {!m.streaming && m.sources && (
                    <Box sx={{ mt: 1.25 }}>
                      <SourceList
                        sources={m.sources}
                        toolName={m.toolName}
                        onSelect={onSelectSource}
                        selectedKey={selectedKey}
                        sourceStatus={m.sourceCheck?.byUrl}
                      />
                      {m.sourceCheck?.changed?.length > 0 && (
                        <Alert severity="warning" variant="outlined" sx={{ mt: 1, py: 0, '& .MuiAlert-message': { py: 0.75 } }}>
                          <Typography variant="body2">{t('chat.staleSources', { count: m.sourceCheck.changed.length })}</Typography>
                          {m.sourceCheck.changed[0]?.latestChange?.summary && (
                            <Typography variant="caption" color="text.secondary" display="block">
                              {m.sourceCheck.changed[0].latestChange.summary}
                            </Typography>
                          )}
                        </Alert>
                      )}
                    </Box>
                  )}

                  {!m.streaming && m.labTests?.length > 0 && (
                    <Chip
                      size="small"
                      variant="outlined"
                      color="primary"
                      icon={<ScienceOutlinedIcon />}
                      label={t('lab.usedContext', { count: m.labTests.length })}
                      onClick={onOpenLab}
                      sx={{ mt: 1 }}
                    />
                  )}

                  {!m.streaming && !m.error && m.text && m.rating && (
                    <FeedbackBar
                      rated={m.rating.rated}
                      onRate={async (rating, comment) => {
                        await submitFeedback({
                          threadId,
                          userMessage: m.rating.question || '',
                          response: m.text,
                          language: i18n.language || DEFAULT_LANGUAGE,
                          ragResponse: m.rating.ragResponse,
                          toolName: m.toolName,
                          toolReason: m.rating.toolReason,
                          metadata: m.sources || [],
                          rating,
                          comment,
                        });
                        updateById(m.id, { rating: { ...m.rating, rated: rating } });
                      }}
                    />
                  )}

                  {!m.streaming && m.related?.length > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="overline" color="text.secondary">{t('chat.related')}</Typography>
                      <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.5 }}>
                        {m.related.map((q, i) => (
                          <Chip key={i} size="small" variant="outlined" label={q} clickable onClick={() => setInput(q)} />
                        ))}
                      </Stack>
                    </Box>
                  )}
                </Box>
              ) : (
                <>
                  <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>{m.text}</Typography>
                  {m.attachments?.length > 0 && (
                    <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.75 }}>
                      {m.attachments.map((a, i) => (
                        <Chip
                          key={i}
                          size="small"
                          icon={<InsertDriveFileOutlinedIcon />}
                          label={a.name}
                          sx={{ bgcolor: 'rgba(255,255,255,0.18)', color: 'inherit', '& .MuiChip-icon': { color: 'inherit' } }}
                        />
                      ))}
                    </Stack>
                  )}
                </>
              )}
            </Paper>
          ))}
        </Stack>
      </Box>

      <Divider />

      {asOf && (
        <Box sx={{ px: 1.5, pt: 1 }}>
          <AsOfChip value={asOf} onClear={() => setAsOf('')} />
        </Box>
      )}

      {/* Pending attachments (above the input): filename + size, spinner while extracting. */}
      {attachments.length > 0 && (
        <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ px: 1.5, pt: 1 }}>
          {attachments.map((a) => (
            <Chip
              key={a.id}
              size="small"
              variant="outlined"
              icon={
                a.status === 'extracting'
                  ? <CircularProgress size={12} />
                  : <InsertDriveFileOutlinedIcon />
              }
              color={a.status === 'error' ? 'error' : 'default'}
              label={
                a.status === 'error'
                  ? `${a.name} — ${a.error === 'size' ? t('chat.fileTooLarge') : a.error === 'type' ? t('chat.fileType') : t('chat.fileError')}`
                  : `${a.name} · ${humanSize(a.size)}`
              }
              onDelete={() => removeAttachment(a.id)}
            />
          ))}
        </Stack>
      )}

      <Stack direction="row" spacing={1} sx={{ p: 1.5 }} alignItems="flex-end">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={onFilesSelected}
        />
        <Tooltip arrow title={t('chat.attach', { max: MAX_FILES, mb: Math.round(MAX_FILE_BYTES / (1024 * 1024)) })}>
          <span>
            <IconButton
              onClick={() => fileInputRef.current?.click()}
              disabled={busy || Boolean(pending) || attachments.length >= MAX_FILES}
            >
              <AttachFileIcon />
            </IconButton>
          </span>
        </Tooltip>
        <AsOfPicker value={asOf} onChange={setAsOf} disabled={busy || Boolean(pending)} />
        <TextField
          fullWidth
          size="small"
          multiline
          maxRows={5}
          placeholder={labWaiting ? t('lab.waitPlaceholder') : pending ? t('clarify.inputPlaceholder') : t('chat.placeholder')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={busy || labWaiting}
        />
        <IconButton
          color="primary"
          onClick={send}
          disabled={
            busy
            || labWaiting
            || attachments.some((a) => a.status === 'extracting')
            || (!input.trim() && (Boolean(pending) || !attachments.some((a) => a.status === 'ready')))
          }
        >
          <SendIcon />
        </IconButton>
      </Stack>

      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', textAlign: 'center', px: 2, pb: 1 }}
      >
        {t('chat.disclaimer')}
      </Typography>
    </Box>
  );
}
