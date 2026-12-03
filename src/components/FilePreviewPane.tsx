import React, { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js';
import { Copy, Check, ExternalLink, FolderOpen, Globe, Image as ImageIcon, FileCode2, X, RefreshCw, Bug, Send, Maximize2, Minimize2 } from 'lucide-react';
import { AppLanguage, tr } from '../i18n';

export type FileKind = 'html' | 'image' | 'textCode' | 'script' | 'binary';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']);
const SCRIPT_EXTS = new Set(['.bat', '.cmd', '.ps1', '.sh', '.vbs']);
const TEXT_CODE_EXTS = new Set([
  '.txt', '.md', '.markdown', '.log', '.json', '.jsonc', '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf',
  '.properties', '.env', '.xml', '.csv', '.tsv', '.css', '.scss', '.less', '.js', '.mjs', '.cjs', '.ts',
  '.tsx', '.jsx', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.hpp', '.cs', '.php', '.rb', '.sql',
  '.lua', '.dart', '.kt', '.swift', '.vue', '.svelte', '.gitignore', '.dockerfile',
]);

export function classifyFile(fp: string): FileKind {
  const clean = String(fp || '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot) : '';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (SCRIPT_EXTS.has(ext)) return 'script';
  if (TEXT_CODE_EXTS.has(ext)) return 'textCode';
  return 'binary';
}

export function FilePreviewPane({
  filePath,
  titleLabel,
  lang,
  isExpanded,
  isResizing,
  onToggleExpand,
  onSendRuntimeErrors,
  onClose,
}: {
  filePath: string;
  titleLabel: string;
  lang?: AppLanguage;
  isExpanded?: boolean;
  isResizing?: boolean;
  onToggleExpand?: () => void;
  onSendRuntimeErrors?: (filePath: string, errors: string[]) => void;
  onClose: () => void;
}) {
  const kind = useMemo(() => classifyFile(filePath), [filePath]);
  const fileName = filePath.split(/[\\/]/).pop() || filePath;
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [textData, setTextData] = useState<{ content?: string; size?: number; truncated?: boolean; error?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [showErrorDetail, setShowErrorDetail] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setRuntimeErrors([]);
    setShowErrorDetail(false);
  }, [filePath, reloadKey]);

  const attachIframeErrorProbe = () => {
    try {
      const win = iframeRef.current?.contentWindow as any;
      if (!win || win.__yijieErrorProbeAttached) return;
      win.__yijieErrorProbeAttached = true;

      const pushErr = (msg: string) => {
        const clean = String(msg || '').trim().slice(0, 600);
        if (!clean) return;
        setRuntimeErrors((prev) => (prev.includes(clean) ? prev : [...prev.slice(-14), clean]));
      };

      win.addEventListener('error', (ev: any) => {
        const loc = ev?.filename ? ` (${ev.filename.split('/').pop()}:${ev.lineno || 0}:${ev.colno || 0})` : '';
        pushErr(`[Runtime Error] ${ev?.message || 'Script error'}${loc}`);
      });

      win.addEventListener('unhandledrejection', (ev: any) => {
        const reason = ev?.reason?.stack || ev?.reason?.message || String(ev?.reason || 'Unhandled Promise Rejection');
        pushErr(`[Promise Rejection] ${reason}`);
      });

      const origErr = win.console?.error;
      if (typeof origErr === 'function') {
        win.console.error = (...args: any[]) => {
          try {
            const text = args
              .map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'object' ? JSON.stringify(a) : String(a)))
              .join(' ');
            pushErr(`[console.error] ${text}`);
          } catch (_) {}
          return origErr.apply(win.console, args);
        };
      }
    } catch (_) {}
  };

  useEffect(() => {
    let alive = true;
    setImgUrl(null);
    setTextData(null);
    if (kind === 'image') {
      setLoading(true);
      window.teaparty.readLocalImageDataUrl(filePath).then((u) => {
        if (alive) {
          setImgUrl(u);
          setLoading(false);
        }
      });
    } else if (kind === 'textCode' || kind === 'script') {
      setLoading(true);
      window.teaparty.readTextPreview(filePath).then((res) => {
        if (alive) {
          setTextData(res);
          setLoading(false);
        }
      });
    }
    return () => {
      alive = false;
    };
  }, [filePath, kind, reloadKey]);

  const highlightedHtml = useMemo(() => {
    if (!textData?.content) return '';
    try {
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      const langMap: Record<string, string> = {
        js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
        ts: 'typescript', tsx: 'typescript', py: 'python', ps1: 'powershell',
        bat: 'dos', cmd: 'dos', sh: 'bash', yml: 'yaml', md: 'markdown',
        properties: 'ini', cfg: 'ini', conf: 'ini', log: 'plaintext', txt: 'plaintext',
      };
      const lang = langMap[ext] || ext;
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(textData.content, { language: lang }).value;
      }
      return hljs.highlightAuto(textData.content.slice(0, 60000)).value;
    } catch (_) {
      return textData.content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  }, [textData?.content, fileName]);

  return (
    <div className="flex-1 liquid-glass rounded-2xl p-3 flex flex-col gap-2 min-h-0">
      <div className="flex items-center justify-between border-b border-white/10 pb-2 gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-cyan-300 truncate min-w-0">
          {kind === 'html' ? (
            <Globe size={15} className="shrink-0" />
          ) : kind === 'image' ? (
            <ImageIcon size={15} className="shrink-0" />
          ) : (
            <FileCode2 size={15} className="shrink-0" />
          )}
          <span className="truncate" title={filePath}>
            {titleLabel}：{fileName}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(kind === 'textCode' || kind === 'script') && textData?.content && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(textData.content || '');
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              title="复制全部文件内容"
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 cursor-pointer"
            >
              {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          )}
          {onToggleExpand && (
            <button
              onClick={onToggleExpand}
              title={isExpanded ? '还原预览宽度' : '宽屏展开预览'}
              className="p-1 text-slate-300 hover:text-cyan-300 cursor-pointer"
            >
              {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          )}
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            title="刷新预览"
            className="p-1 text-slate-300 hover:text-cyan-300 cursor-pointer"
          >
            <RefreshCw size={13} />
          </button>
          <button
            onClick={() => window.teaparty.revealInFolder(filePath)}
            title="打开所在目录"
            className="p-1 text-slate-300 hover:text-emerald-300 cursor-pointer"
          >
            <FolderOpen size={14} />
          </button>
          {kind !== 'binary' && (
            <button
              onClick={() => window.teaparty.openPath(filePath)}
              title={kind === 'html' ? '用外部浏览器打开' : '用系统默认程序打开'}
              className="p-1 text-slate-300 hover:text-cyan-300 cursor-pointer"
            >
              <ExternalLink size={14} />
            </button>
          )}
          <button
            onClick={onClose}
            title="关闭预览返回控制舱"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {kind === 'html' && runtimeErrors.length > 0 && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-2.5 py-2 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => setShowErrorDetail((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-200 hover:text-white cursor-pointer truncate"
            >
              <Bug size={13} className="text-rose-400 shrink-0" />
              <span>
                {tr(lang, 'previewErrorsFound').replace('{n}', String(runtimeErrors.length))}
              </span>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              {onSendRuntimeErrors && (
                <button
                  onClick={() => onSendRuntimeErrors(filePath, runtimeErrors)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-400 text-slate-950 font-bold text-[11px] hover:opacity-90 cursor-pointer"
                >
                  <Send size={11} />
                  <span>{tr(lang, 'previewSendErrorsToAi')}</span>
                </button>
              )}
              <button
                onClick={() => setRuntimeErrors([])}
                className="text-[11px] text-rose-200/70 hover:text-white px-1 cursor-pointer"
                title={tr(lang, 'clearTip')}
              >
                ×
              </button>
            </div>
          </div>
          {showErrorDetail && (
            <div className="max-h-28 overflow-auto rounded-lg bg-black/45 p-2 font-mono text-[10.5px] text-rose-200 space-y-1 select-text">
              {runtimeErrors.map((err, i) => (
                <div key={i} className="break-all border-b border-white/5 pb-1 last:border-0">
                  {err}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {kind === 'html' && (
        <iframe
          ref={iframeRef}
          onLoad={attachIframeErrorProbe}
          key={`${filePath}-${reloadKey}`}
          src={`teaparty-local://local/${filePath
            .replace(/\\/g, '/')
            .split('/')
            .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
            .join('/')}`}
          sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"
          className={`flex-1 w-full rounded-xl bg-white border border-white/15 ${isResizing ? 'pointer-events-none' : ''}`}
          title="HTML Preview"
        />
      )}

      {kind === 'image' && (
        <div className="flex-1 rounded-xl bg-black/35 border border-white/10 flex items-center justify-center p-3 overflow-auto">
          {loading ? (
            <span className="text-xs text-slate-400">正在加载图片...</span>
          ) : imgUrl ? (
            <img src={imgUrl} alt={fileName} className="max-w-full max-h-full object-contain rounded-lg shadow-xl" />
          ) : (
            <span className="text-xs text-rose-300">图片加载失败或文件不存在</span>
          )}
        </div>
      )}

      {(kind === 'textCode' || kind === 'script') && (
        <div className="preview-code-box flex-1 min-h-0 flex flex-col rounded-xl bg-[#0d1324] border border-white/10 overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-xs preview-code-muted">正在读取文件内容...</div>
          ) : textData?.error ? (
            <div className="flex-1 flex items-center justify-center text-xs text-rose-300 px-4 text-center">
              {textData.error}
            </div>
          ) : (
            <>
              <div className="preview-code-header px-3 py-1.5 bg-white/5 border-b border-white/10 flex items-center justify-between text-[10.5px] font-mono">
                <span className="truncate">{filePath}</span>
                <span className="shrink-0 ml-2">
                  {textData?.size != null ? `${(textData.size / 1024).toFixed(1)} KB` : ''}
                  {textData?.truncated ? ' (仅预览前 512KB)' : ''}
                </span>
              </div>
              <pre className="preview-code-pre flex-1 overflow-auto p-3 text-[12px] leading-relaxed font-mono select-text m-0">
                <code dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
              </pre>
            </>
          )}
        </div>
      )}

      {kind === 'binary' && (
        <div className="flex-1 rounded-xl bg-black/30 border border-white/10 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <FileCode2 size={32} className="text-slate-400" />
          <div className="text-xs text-slate-300 font-semibold break-all">{fileName}</div>
          <div className="text-[11px] text-slate-400">该文件为二进制/压缩包格式，不支持文本预览</div>
          <button
            onClick={() => window.teaparty.revealInFolder(filePath)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-400/20 border border-emerald-400/45 text-emerald-200 text-xs cursor-pointer"
          >
            <FolderOpen size={14} /> 打开所在目录
          </button>
        </div>
      )}
    </div>
  );
}
