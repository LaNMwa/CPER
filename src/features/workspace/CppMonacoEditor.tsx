'use client';

import React, { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import { withBasePath } from '@/lib/paths';

let loaderConfigured = false;
function ensureLocalMonacoLoader() {
  if (loaderConfigured || typeof window === 'undefined') return;
  loader.config({
    paths: {
      vs: withBasePath('/vendor/monaco/vs'),
    },
  });
  loaderConfigured = true;
}

export function CppMonacoEditor({
  value,
  onChange,
  onRunShortcut,
  theme,
  height = '380px',
}: {
  value: string;
  onChange: (nextValue: string) => void;
  onRunShortcut?: () => void;
  theme: 'light' | 'dark';
  height?: string;
}) {
  const [monacoFailed, setMonacoFailed] = useState(false);
  const onRunRef = useRef(onRunShortcut);
  onRunRef.current = onRunShortcut;

  useEffect(() => {
    ensureLocalMonacoLoader();
  }, []);

  const handleMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current?.();
    });
  };

  if (monacoFailed) {
    return (
      <textarea
        aria-label="C++17 程式碼編輯器（備援模式）"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        className="w-full font-mono text-sm p-3 rounded-lg border"
        style={{
          minHeight: height,
          background: 'var(--code-bg)',
          color: 'var(--code-ink)',
          borderColor: 'var(--line)',
        }}
      />
    );
  }

  return (
    <div
      className="rounded-lg overflow-hidden border"
      style={{ borderColor: 'var(--line)', minHeight: height }}
      data-testid="monaco-wrapper"
    >
      <Editor
        height={height}
        language="cpp"
        theme={theme === 'dark' ? 'vs-dark' : 'vs'}
        value={value}
        onChange={(v) => onChange(v ?? '')}
        onMount={handleMount}
        loading={
          <textarea
            aria-label="C++17 程式碼編輯器（載入中）"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                onRunRef.current?.();
              }
            }}
            className="w-full h-full font-mono text-sm p-3 border-0"
            style={{
              minHeight: height,
              background: 'var(--code-bg)',
              color: 'var(--code-ink)',
            }}
          />
        }
        options={{
          fontSize: 14,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          minimap: { enabled: false },
          automaticLayout: true,
          tabSize: 4,
          insertSpaces: true,
          autoIndent: 'full',
          bracketPairColorization: { enabled: true },
          matchBrackets: 'always',
          scrollBeyondLastLine: false,
          wordWrap: 'off',
          lineNumbers: 'on',
          padding: { top: 10, bottom: 10 },
        }}
      />
      <noscript>
        <button type="button" onClick={() => setMonacoFailed(true)}>
          切換純文字編輯器
        </button>
      </noscript>
    </div>
  );
}
