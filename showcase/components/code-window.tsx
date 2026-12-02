'use client';

import type { ReactNode } from 'react';
import { Check, Clipboard, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export function CodeWindow({ code, label, children }: { code: string; label: string; children: ReactNode }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const codeRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      const selection = window.getSelection();
      if (selection && codeRef.current) {
        const range = document.createRange();
        range.selectNodeContents(codeRef.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setStatus('failed');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus('idle'), 2200);
  }

  return <div className="code-window">
    <div className="code-bar"><span><Terminal size={15} aria-hidden /> {label}</span>
      <button type="button" className="copy-button" onClick={copy}>
        {status === 'copied' ? <Check size={14} aria-hidden /> : <Clipboard size={14} aria-hidden />}
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Selected' : 'Copy'}
      </button>
    </div>
    <div className="highlighted-code" ref={codeRef} tabIndex={0} aria-label={label}>{children}</div>
    <span className="sr-only" role="status">{status === 'copied' ? 'Code copied' : status === 'failed' ? 'Code selected. Use your keyboard to copy it.' : ''}</span>
  </div>;
}
