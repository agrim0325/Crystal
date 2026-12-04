import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { Plus, X, RefreshCw, Trash2, Terminal as TerminalIcon } from 'lucide-react';
import axios from 'axios';
import { useAppStore } from '../../store';

interface TerminalTab {
  id: string;
  title: string;
  shell?: string;
  cwd?: string;
}

export default function TerminalView() {
  const currentRepository = useAppStore((state) => state.currentRepository);
  const [tabs, setTabs] = useState<TerminalTab[]>([
    { id: 'default', title: 'Terminal 1', shell: 'PowerShell' },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('default');

  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  // Sync session list from backend to pick up any sessions spawned by AI
  const syncSessions = useCallback(async () => {
    try {
      const res = await axios.get('/api/terminal/sessions');
      const sessions = res.data?.sessions || [];
      if (Array.isArray(sessions) && sessions.length > 0) {
        setTabs((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const newTabs = [...prev];
          for (const s of sessions) {
            if (!existingIds.has(s.id)) {
              newTabs.push({
                id: s.id,
                title: s.title || `Terminal ${newTabs.length + 1}`,
                shell: s.shell,
                cwd: s.cwd,
              });
            }
          }
          return newTabs;
        });
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    syncSessions();
    const interval = setInterval(syncSessions, 5000);
    return () => clearInterval(interval);
  }, [syncSessions]);

  const createTab = async (shellType: string = 'powershell') => {
    const newId = `term-${Date.now().toString(36)}`;
    const title = shellType === 'cmd' ? `CMD ${tabs.length + 1}` : `PS ${tabs.length + 1}`;
    const targetCwd = currentRepository?.path || '';

    try {
      await axios.post('/api/terminal/sessions', {
        session_id: newId,
        cwd: targetCwd,
        shell: shellType,
        title,
      });
    } catch (_) {}

    const newTab: TerminalTab = {
      id: newId,
      title,
      shell: shellType,
      cwd: targetCwd,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
  };

  const closeTab = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tabs.length === 1) return;

    try {
      await axios.delete(`/api/terminal/sessions/${id}`);
    } catch (_) {}

    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[0].id);
    }
  };

  useEffect(() => {
    if (!terminalRef.current) return;

    // Dispose previous instance cleanly
    if (xtermInstance.current) {
      try {
        xtermInstance.current.dispose();
      } catch (_) {}
      xtermInstance.current = null;
    }
    if (socketRef.current) {
      try {
        socketRef.current.close();
      } catch (_) {}
      socketRef.current = null;
    }

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Code", "Fira Code", monospace',
      theme: {
        background: '#181825',
        foreground: '#cdd6f4',
        cursor: '#f5e0dc',
        selectionBackground: '#585b7066',
        black: '#45475a',
        red: '#f38ba8',
        green: '#a6e3a1',
        yellow: '#f9e2af',
        blue: '#89b4fa',
        magenta: '#f5c2e7',
        cyan: '#94e2d5',
        white: '#bac2de',
      },
      scrollback: 5000,
      convertEol: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());

    term.open(terminalRef.current);
    // Initial fit after DOM attachment
    requestAnimationFrame(() => {
      try {
        fitAddon.fit();
      } catch (_) {}
    });

    xtermInstance.current = term;
    fitAddonRef.current = fitAddon;

    // WebSocket connection with target repository cwd
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    const port = window.location.port === '5173' ? '8000' : window.location.port || '8000';
    const cwdParam = currentRepository?.path ? `?cwd=${encodeURIComponent(currentRepository.path)}` : '';
    const wsUrl = `${proto}//${host}:${port}/ws/terminal/${activeTabId}${cwdParam}`;

    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      term.write('\x1b[32m[Connected to Crystal Terminal Session]\x1b[0m\r\n');
      ws.send(JSON.stringify({ type: 'resize', rows: term.rows, cols: term.cols }));
      // Send an enter (newline) on initial connect so the prompt and very first command are cleanly aligned on a fresh line
      setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', data: '\r\n' }));
        }
      }, 300);
    };

    ws.onmessage = (event) => {
      term.write(event.data);
    };

    ws.onclose = () => {
      term.write('\r\n\x1b[33m[Terminal disconnected]\x1b[0m\r\n');
    };

    // Keystroke handler with DA inquiry filter to prevent ^[[?1;2c artifacts
    term.onData((data) => {
      // Filter out auto-generated terminal identity inquiries (e.g. \x1b[?1;2c)
      if (data && data.startsWith('\x1b[?') && data.endsWith('c')) {
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const handleResize = () => {
      try {
        fitAddon.fit();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', rows: term.rows, cols: term.cols }));
        }
      } catch (_) {}
    };

    // Attach ResizeObserver to container element for dynamic resizing when dock expands/collapses
    let resizeObserver: ResizeObserver | null = null;
    if (terminalRef.current) {
      resizeObserver = new ResizeObserver(() => {
        handleResize();
      });
      resizeObserver.observe(terminalRef.current);
    }

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
      term.dispose();
    };
  }, [activeTabId, currentRepository?.path]);

  return (
    <div className="flex flex-col h-full bg-[#181825] text-gray-200">
      {/* Tab bar */}
      <div className="flex items-center justify-between border-b border-gray-800 bg-[#11111b] px-2 py-1 text-xs select-none">
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`flex items-center gap-2 px-3 py-1 rounded cursor-pointer transition-colors ${
                activeTabId === tab.id
                  ? 'bg-[#181825] text-blue-400 border-t-2 border-blue-500 font-medium'
                  : 'text-gray-400 hover:bg-[#1e1e2e] hover:text-gray-200'
              }`}
              title={tab.cwd ? `Working directory: ${tab.cwd}` : tab.title}
            >
              <TerminalIcon size={12} className={activeTabId === tab.id ? 'text-blue-400' : 'text-gray-500'} />
              <span>{tab.title}</span>
              {tabs.length > 1 && (
                <button
                  onClick={(e) => closeTab(tab.id, e)}
                  className="hover:text-red-400 rounded p-0.5 ml-1 transition-colors"
                  title="Close Terminal Session"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}

          {/* New Tab Dropdown */}
          <div className="relative">
            <button
              onClick={() => createTab('powershell')}
              className="p-1 text-gray-400 hover:text-gray-100 hover:bg-[#1e1e2e] rounded flex items-center gap-0.5"
              title="New PowerShell Terminal (Click for options)"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-gray-400">
          {currentRepository?.path && (
            <span className="text-[11px] text-gray-500 font-mono hidden md:inline truncate max-w-xs">
              {currentRepository.path}
            </span>
          )}
          <button
            onClick={() => xtermInstance.current?.clear()}
            className="p-1 hover:text-gray-100 hover:bg-[#1e1e2e] rounded transition-colors"
            title="Clear terminal buffer"
          >
            <Trash2 size={13} />
          </button>
          <button
            onClick={() => fitAddonRef.current?.fit()}
            className="p-1 hover:text-gray-100 hover:bg-[#1e1e2e] rounded transition-colors"
            title="Refit layout"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Terminal Viewport */}
      <div className="flex-1 p-2 overflow-hidden" ref={terminalRef} />
    </div>
  );
}
