import React, { useState } from 'react';
import { HelpCircle, Send, X } from 'lucide-react';
import { PendingUserQuestion } from '../../types';
import { AppLanguage, tr } from '../../i18n';

export function UserQuestionModal({
  question,
  projectName,
  lang,
  onSubmit,
  onCancel,
}: {
  question: PendingUserQuestion;
  projectName?: string;
  lang?: AppLanguage;
  onSubmit: (answer: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState('');

  const handleSend = () => {
    const val = text.trim();
    if (!val) return;
    onSubmit(val);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[540px] max-w-[95vw] flex flex-col p-5 border border-cyan-400/50 shadow-2xl space-y-3.5">
        <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <HelpCircle size={18} className="text-cyan-300 shrink-0" />
            <div>
              {projectName && <div className="text-[11px] text-cyan-200">{projectName}</div>}
              <div className="font-bold text-sm text-white">
                {tr(lang, 'askUserTitle').replace('{agent}', question.agentName)}
              </div>
              <div className="text-[11px] text-slate-400">{tr(lang, 'askUserSub')}</div>
            </div>
          </div>
          <button onClick={onCancel} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X size={17} />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 text-sm text-slate-100 leading-relaxed whitespace-pre-wrap select-text">
          {question.question}
        </div>

        {question.options && question.options.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-400">{tr(lang, 'askUserQuickPick')}</div>
            <div className="flex flex-wrap gap-2">
              {question.options.map((opt, idx) => (
                <button
                  key={idx}
                  onClick={() => onSubmit(opt)}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/45 hover:bg-cyan-500/35 text-xs text-cyan-100 font-medium cursor-pointer transition text-left"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={question.placeholder || tr(lang, 'askUserInputPlaceholder')}
            className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 focus:border-cyan-400 outline-none text-xs text-white"
          />
          <button
            disabled={!text.trim()}
            onClick={handleSend}
            className="flex items-center gap-1 px-3.5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send size={13} />
            <span>{tr(lang, 'send')}</span>
          </button>
        </div>

        <div className="flex justify-end">
          <button onClick={onCancel} className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer">
            {tr(lang, 'askUserSkip')}
          </button>
        </div>
      </div>
    </div>
  );
}
