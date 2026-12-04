import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Cpu, Square, FileText, RefreshCw, Plus, Play, X } from 'lucide-react';
import { useAppStore } from '../../store';

interface ProcessItem {
  task_id: string;
  name: string;
  command: string;
  cwd: string;
  created_at: string;
  is_alive: boolean;
  returncode: number | null;
}

export default function ProcessMonitor() {
  const currentRepository = useAppStore((state) => state.currentRepository);
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [logs, setLogs] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [isSpawning, setIsSpawning] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

  // New Process Form state
  const [cmdInput, setCmdInput] = useState('');
  const [nameInput, setNameInput] = useState('');

  const logContainerRef = useRef<HTMLPreElement>(null);

  const fetchProcesses = async () => {
    try {
      const res = await axios.get('/api/processes');
      setProcesses(res.data.processes || []);
    } catch (e) {
      // ignore
    }
  };

  const fetchLogs = async (taskId: string) => {
    setSelectedTaskId(taskId);
    setLoading(true);
    try {
      const res = await axios.get(`/api/processes/${taskId}/logs?tail=300`);
      setLogs(res.data.logs || 'No logs recorded yet.');
    } catch (e: any) {
      setLogs(`Error reading logs: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const terminateProcess = async (taskId: string) => {
    if (!confirm('Are you sure you want to terminate this background process?')) return;
    try {
      await axios.delete(`/api/processes/${taskId}`);
      fetchProcesses();
      if (selectedTaskId === taskId) {
        fetchLogs(taskId);
      }
    } catch (e: any) {
      alert(`Failed to terminate: ${e.message}`);
    }
  };

  const handleStartProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    try {
      const res = await axios.post('/api/processes', {
        command: cmdInput.trim(),
        name: nameInput.trim() || undefined,
        cwd: currentRepository?.path || undefined,
      });
      setCmdInput('');
      setNameInput('');
      setIsSpawning(false);
      await fetchProcesses();
      if (res.data?.task_id) {
        setSelectedTaskId(res.data.task_id);
        fetchLogs(res.data.task_id);
      }
    } catch (err: any) {
      alert(`Failed to spawn process: ${err.response?.data?.detail || err.message}`);
    }
  };

  useEffect(() => {
    fetchProcesses();
    const interval = setInterval(fetchProcesses, 3000);
    return () => clearInterval(interval);
  }, []);

  // Auto-refresh logs for the active selected process if it is running
  useEffect(() => {
    if (!selectedTaskId) return;
    const current = processes.find((p) => p.task_id === selectedTaskId);
    if (!current || !current.is_alive) return;

    const logInterval = setInterval(() => {
      fetchLogs(selectedTaskId);
    }, 2000);

    return () => clearInterval(logInterval);
  }, [selectedTaskId, processes]);

  // Auto-scroll to bottom of log buffer
  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  return (
    <div className="flex flex-col h-full bg-[#181825] text-gray-200">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-800 bg-[#11111b] px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <Cpu size={14} className="text-green-400" />
          <span className="font-semibold text-gray-200">Background Processes & Daemons</span>
          <span className="text-gray-500 font-mono">({processes.length})</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsSpawning(!isSpawning)}
            className="flex items-center gap-1 px-2 py-0.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs transition-colors"
            title="Launch a new background daemon or dev server"
          >
            <Plus size={13} />
            <span>New Process</span>
          </button>
          <button
            onClick={fetchProcesses}
            className="p-1 text-gray-400 hover:text-gray-200 hover:bg-[#1e1e2e] rounded"
            title="Refresh process list"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* New Process Drawer Form */}
      {isSpawning && (
        <form
          onSubmit={handleStartProcess}
          className="bg-[#1e1e2e] border-b border-gray-700 p-3 text-xs flex flex-wrap gap-2 items-center"
        >
          <div className="flex-1 min-w-[200px]">
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="Command (e.g. npm run dev, python app.py, pytest -v)"
              className="w-full bg-[#11111b] text-gray-100 px-2.5 py-1.5 rounded border border-gray-600 focus:border-blue-500 focus:outline-none font-mono text-xs"
              autoFocus
            />
          </div>
          <div className="w-48">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Process Label (optional)"
              className="w-full bg-[#11111b] text-gray-100 px-2.5 py-1.5 rounded border border-gray-600 focus:border-blue-500 focus:outline-none text-xs"
            />
          </div>
          <button
            type="submit"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-500 text-white font-medium rounded transition-colors"
          >
            <Play size={12} />
            <span>Run</span>
          </button>
          <button
            type="button"
            onClick={() => setIsSpawning(false)}
            className="p-1.5 text-gray-400 hover:text-gray-200 hover:bg-[#313244] rounded"
          >
            <X size={14} />
          </button>
        </form>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Left: Process List */}
        <div className="w-1/2 border-r border-gray-800 overflow-y-auto p-2 space-y-1 text-xs">
          {processes.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              <Cpu size={28} className="mx-auto text-gray-600 mb-2" />
              <p>No active background daemons running.</p>
              <p className="text-[11px] text-gray-600 mt-1">
                Click <strong>"New Process"</strong> to launch dev servers, watch scripts, or long-running tasks.
              </p>
            </div>
          ) : (
            processes.map((proc) => (
              <div
                key={proc.task_id}
                onClick={() => fetchLogs(proc.task_id)}
                className={`p-2.5 rounded border transition-colors cursor-pointer ${
                  selectedTaskId === proc.task_id
                    ? 'bg-[#1e1e2e] border-blue-500 shadow-sm'
                    : 'bg-[#11111b] border-gray-800 hover:border-gray-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2 font-mono">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        proc.is_alive ? 'bg-green-400 animate-pulse' : 'bg-gray-500'
                      }`}
                    />
                    <span className="font-semibold text-gray-100">{proc.name}</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${
                      proc.is_alive
                        ? 'bg-green-950 text-green-300 border border-green-800'
                        : 'bg-gray-800 text-gray-400'
                    }`}
                  >
                    {proc.is_alive ? 'Running' : `Exited (${proc.returncode ?? 0})`}
                  </span>
                </div>

                <p className="text-gray-400 font-mono text-[11px] truncate mb-2">
                  $ {proc.command}
                </p>

                <div className="flex items-center justify-between text-[11px] text-gray-500">
                  <span className="truncate max-w-[140px] font-mono">ID: {proc.task_id}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        fetchLogs(proc.task_id);
                      }}
                      className="flex items-center gap-1 text-blue-400 hover:text-blue-300"
                    >
                      <FileText size={11} /> Logs
                    </button>
                    {proc.is_alive && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          terminateProcess(proc.task_id);
                        }}
                        className="flex items-center gap-1 text-red-400 hover:text-red-300"
                      >
                        <Square size={11} /> Terminate
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right: Log Viewer */}
        <div className="w-1/2 flex flex-col bg-[#11111b]">
          <div className="px-3 py-1.5 border-b border-gray-800 text-xs font-semibold text-gray-400 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span>Process Console Output</span>
              {selectedTaskId && (
                <span className="font-mono text-gray-500 text-[11px]">
                  ({processes.find((p) => p.task_id === selectedTaskId)?.name || selectedTaskId})
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1 text-[11px] text-gray-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="rounded bg-gray-700 border-gray-600 text-blue-500 focus:ring-0"
                />
                Auto-scroll
              </label>
              {selectedTaskId && (
                <button
                  onClick={() => fetchLogs(selectedTaskId)}
                  className="text-blue-400 hover:text-blue-300 flex items-center gap-1 text-[11px]"
                >
                  <RefreshCw size={11} className={loading ? 'animate-spin' : ''} /> Refresh
                </button>
              )}
            </div>
          </div>
          <pre
            ref={logContainerRef}
            className="flex-1 p-3 text-xs font-mono text-gray-300 overflow-auto whitespace-pre-wrap leading-relaxed select-text"
          >
            {logs || (selectedTaskId ? 'Waiting for process logs...' : 'Select a process on the left or click "New Process" above.')}
          </pre>
        </div>
      </div>
    </div>
  );
}
