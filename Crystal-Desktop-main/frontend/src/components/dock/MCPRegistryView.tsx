import { useState, useEffect } from 'react';
import axios from 'axios';
import { Server, RefreshCw, CheckCircle2, XCircle, AlertCircle, Wrench } from 'lucide-react';

interface MCPServerInfo {
  name: string;
  status: string;
  tools_count: number;
  tools: string[];
  error?: string;
  type: string;
}

export default function MCPRegistryView() {
  const [servers, setServers] = useState<MCPServerInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedServer, setSelectedServer] = useState<MCPServerInfo | null>(null);

  const fetchServers = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/mcp/servers');
      setServers(res.data.servers || []);
      if (res.data.servers && res.data.servers.length > 0 && !selectedServer) {
        setSelectedServer(res.data.servers[0]);
      }
    } catch (e) {
      console.error('Failed to load MCP servers:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchServers();
  }, []);

  return (
    <div className="flex h-full bg-[#181825] text-gray-200 select-none overflow-hidden text-xs">
      {/* Left List of Servers */}
      <div className="w-64 border-r border-gray-800 bg-[#11111b] flex flex-col shrink-0">
        <div className="p-3 border-b border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server size={14} className="text-purple-400" />
            <span className="font-semibold text-gray-100">MCP Servers</span>
          </div>
          <button
            onClick={fetchServers}
            disabled={loading}
            className="p-1 text-gray-400 hover:text-white rounded hover:bg-gray-800 transition-colors"
            title="Refresh servers"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {servers.length === 0 ? (
            <div className="text-gray-500 italic p-3 text-center">
              No MCP servers configured in crystal_mcp.json
            </div>
          ) : (
            servers.map((s) => (
              <button
                key={s.name}
                onClick={() => setSelectedServer(s)}
                className={`w-full text-left p-2 rounded-lg flex items-center justify-between transition-colors ${
                  selectedServer?.name === s.name
                    ? 'bg-[#181825] text-purple-300 border border-purple-500/40'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-[#181825]/50'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  {s.status === 'connected' ? (
                    <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle size={13} className="text-red-400 shrink-0" />
                  )}
                  <span className="font-mono truncate">{s.name}</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 text-gray-400 uppercase">
                  {s.type}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Server Details & Tools */}
      <div className="flex-1 p-4 overflow-y-auto space-y-3">
        {selectedServer ? (
          <div>
            <div className="flex items-center justify-between border-b border-gray-800 pb-3 mb-3">
              <div>
                <h3 className="font-mono text-sm font-bold text-white flex items-center gap-2">
                  <span>{selectedServer.name}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-sans uppercase font-semibold ${
                      selectedServer.status === 'connected'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'bg-red-950 text-red-300 border border-red-800'
                    }`}
                  >
                    {selectedServer.status}
                  </span>
                </h3>
                <p className="text-gray-400 text-[11px] mt-0.5">
                  Transport: {selectedServer.type.toUpperCase()} • Tools discovered: {selectedServer.tools_count}
                </p>
              </div>
            </div>

            {selectedServer.error && (
              <div className="bg-red-950/40 border border-red-800/60 p-2.5 rounded-lg text-red-300 text-xs mb-3 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{selectedServer.error}</span>
              </div>
            )}

            <div>
              <h4 className="font-semibold text-gray-300 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Wrench size={13} className="text-purple-400" />
                <span>Discovered Tools</span>
              </h4>

              {selectedServer.tools.length === 0 ? (
                <p className="text-gray-500 italic text-xs">No tools exported by this server.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {selectedServer.tools.map((tool) => (
                    <div
                      key={tool}
                      className="bg-[#11111b] border border-gray-800 p-2.5 rounded-lg font-mono text-xs text-gray-300"
                    >
                      <div className="font-semibold text-purple-300">{tool}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-gray-500 italic text-center py-8">Select an MCP server from the left to inspect tools</div>
        )}
      </div>
    </div>
  );
}
