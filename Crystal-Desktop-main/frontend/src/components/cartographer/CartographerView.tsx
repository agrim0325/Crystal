import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  Network,
  Flame,
  Bomb,
  RefreshCw,
  FileCode,
  AlertTriangle,
  GitBranch,
} from 'lucide-react';

interface Node {
  id: string;
  name: string;
  path: string;
  indegree: number;
  outdegree: number;
  is_hot: boolean;
  language: string;
  lines: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
}

interface Link {
  source: string;
  target: string;
}

interface HotFile {
  path: string;
  name: string;
  indegree: number;
}

export default function CartographerView() {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [hotFiles, setHotFiles] = useState<HotFile[]>([]);
  const [stats, setStats] = useState({ total_files: 0, total_edges: 0, hot_files_count: 0 });
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);

  // Blast Diff State
  const [diffInput, setDiffInput] = useState('');
  const [blastSeeds, setBlastSeeds] = useState<string[]>([]);
  const [blastCone, setBlastCone] = useState<string[]>([]);
  const [affectedTests, setAffectedTests] = useState<string[]>([]);
  const [blastSummary, setBlastSummary] = useState('');
  const [riskLevel, setRiskLevel] = useState<string | null>(null);
  const [calculatingBlast, setCalculatingBlast] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const fetchGraph = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/world-model/graph');
      const data = res.data;
      const initialNodes: Node[] = (data.nodes || []).map((n: any, idx: number) => {
        const angle = (idx / (data.nodes.length || 1)) * 2 * Math.PI;
        const radius = 180 + Math.random() * 120;
        return {
          ...n,
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        };
      });
      setNodes(initialNodes);
      setLinks(data.links || []);
      setStats(data.stats || { total_files: 0, total_edges: 0, hot_files_count: 0 });
      setHotFiles(data.hot_files || []);
    } catch (e) {
      console.error('Failed to load world model graph:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGraph();
  }, []);

  const runBlastSimulation = async (diffText?: string) => {
    setCalculatingBlast(true);
    try {
      const res = await axios.post('/api/world-model/blast-radius', {
        diff: diffText ?? diffInput,
      });
      const b = res.data;
      setBlastSeeds(b.seed_files || []);
      setBlastCone(b.blast_cone || []);
      setAffectedTests(b.affected_tests || []);
      setBlastSummary(b.summary || '');
      setRiskLevel(b.risk_level || 'low');
    } catch (e) {
      console.error('Blast radius calculation failed:', e);
    } finally {
      setCalculatingBlast(false);
    }
  };

  // Canvas force simulation & rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2 + transform.x, canvas.height / 2 + transform.y);
      ctx.scale(transform.scale, transform.scale);

      const nodeMap = new Map<string, Node>();
      nodes.forEach((n) => nodeMap.set(n.id, n));

      // Draw Edges
      links.forEach((l) => {
        const src = nodeMap.get(l.source);
        const tgt = nodeMap.get(l.target);
        if (!src || !tgt || src.x === undefined || tgt.x === undefined || src.y === undefined || tgt.y === undefined) return;

        const isBlastEdge =
          (blastSeeds.includes(src.id) || blastCone.includes(src.id)) &&
          (blastSeeds.includes(tgt.id) || blastCone.includes(tgt.id));

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(tgt.x, tgt.y);
        ctx.strokeStyle = isBlastEdge ? 'rgba(239, 68, 68, 0.7)' : 'rgba(75, 85, 99, 0.25)';
        ctx.lineWidth = isBlastEdge ? 2 : 1;
        ctx.stroke();
      });

      // Draw Nodes
      nodes.forEach((n) => {
        if (n.x === undefined || n.y === undefined) return;

        const isSeed = blastSeeds.includes(n.id);
        const inBlast = blastCone.includes(n.id);
        const isSelected = selectedNode?.id === n.id;
        const radius = n.is_hot ? 7 : Math.max(4, Math.min(10, 4 + n.indegree));

        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, 2 * Math.PI);

        if (isSeed) {
          ctx.fillStyle = '#f59e0b'; // Amber
        } else if (inBlast) {
          ctx.fillStyle = '#ef4444'; // Red blast cone
        } else if (isSelected) {
          ctx.fillStyle = '#10b981'; // Green selected
        } else if (n.is_hot) {
          ctx.fillStyle = '#a855f7'; // Purple hot file
        } else {
          ctx.fillStyle = '#06b6d4'; // Cyan normal
        }
        ctx.fill();

        // Glow for hot or blast
        if (n.is_hot || inBlast || isSeed) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius + 3, 0, 2 * Math.PI);
          ctx.strokeStyle = inBlast ? 'rgba(239, 68, 68, 0.4)' : isSeed ? 'rgba(245, 158, 11, 0.4)' : 'rgba(168, 85, 247, 0.4)';
          ctx.stroke();
        }

        // Label for hot files, selected, or blast seeds
        if (n.is_hot || isSelected || isSeed || inBlast || transform.scale > 1.4) {
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '10px monospace';
          ctx.fillText(n.name, n.x + radius + 4, n.y + 3);
        }
      });

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [nodes, links, transform, blastSeeds, blastCone, selectedNode]);

  // Handle canvas mouse drag and node clicks
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    isDragging.current = true;
    dragStart.current = { x: e.clientX - transform.x, y: e.clientY - transform.y };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDragging.current) return;
    setTransform((prev) => ({
      ...prev,
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    }));
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    setTransform((prev) => ({
      ...prev,
      scale: Math.max(0.3, Math.min(4, prev.scale * zoomFactor)),
    }));
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = (e.clientX - rect.left - canvas.width / 2 - transform.x) / transform.scale;
    const clickY = (e.clientY - rect.top - canvas.height / 2 - transform.y) / transform.scale;

    const clicked = nodes.find((n) => {
      if (n.x === undefined || n.y === undefined) return false;
      const dx = n.x - clickX;
      const dy = n.y - clickY;
      return Math.sqrt(dx * dx + dy * dy) < 12;
    });

    if (clicked) {
      setSelectedNode(clicked);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0b0f19] text-gray-200 select-none overflow-hidden">
      {/* Top Header */}
      <div className="px-5 py-3 border-b border-gray-800 bg-[#0f172a]/70 backdrop-blur flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-950/60 border border-blue-800 rounded-lg text-blue-400">
            <Network size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] tracking-wider uppercase text-blue-400 font-bold">Cartographer</span>
              <span className="text-gray-500">•</span>
              <h1 className="text-sm font-semibold text-gray-100">Causal World Model</h1>
              <span className="bg-emerald-950/80 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded text-[10px] font-mono">
                live
              </span>
            </div>
            <p className="text-xs text-gray-400">
              Every file and import relationship. Click a node to inspect dependencies, or blast a diff to model potential regression cones.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchGraph}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-xs text-gray-200 rounded-lg border border-gray-700 transition-colors"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Re-Index World Model</span>
          </button>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Panel: Stats & Hot Files */}
        <div className="w-64 border-r border-gray-800/80 bg-[#0d1322] flex flex-col shrink-0 p-4 space-y-4 overflow-y-auto">
          {/* Stats Card */}
          <div className="bg-[#131c31] border border-gray-800 rounded-xl p-3.5 space-y-2">
            <h3 className="text-xs uppercase font-bold tracking-wider text-gray-400">Stats</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-gray-500 block text-[11px]">Files</span>
                <span className="font-mono text-base font-semibold text-white">{stats.total_files}</span>
              </div>
              <div>
                <span className="text-gray-500 block text-[11px]">Edges</span>
                <span className="font-mono text-base font-semibold text-blue-400">{stats.total_edges}</span>
              </div>
            </div>
          </div>

          {/* Hot Files Card */}
          <div className="bg-[#131c31] border border-gray-800 rounded-xl p-3.5 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-2 shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-400">
                <Flame size={14} />
                <span>Hot Files</span>
              </div>
              <span className="text-[10px] text-gray-500">In-degree</span>
            </div>
            <p className="text-[11px] text-gray-400 mb-2.5">
              Highest in-degree — architectural load-bearing choke points.
            </p>

            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              {hotFiles.length === 0 ? (
                <div className="text-xs text-gray-500 italic py-4 text-center">No hot files detected yet</div>
              ) : (
                hotFiles.map((hf) => (
                  <button
                    key={hf.path}
                    onClick={() => {
                      const matched = nodes.find((n) => n.path === hf.path);
                      if (matched) setSelectedNode(matched);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
                      selectedNode?.path === hf.path
                        ? 'bg-orange-950/60 border border-orange-700/60 text-orange-200'
                        : 'hover:bg-gray-800/60 text-gray-300'
                    }`}
                  >
                    <span className="truncate text-left max-w-[130px] font-mono text-[11px]">{hf.name}</span>
                    <span className="font-mono text-xs font-semibold px-1.5 py-0.2 rounded bg-orange-950/80 text-orange-400 border border-orange-800/40">
                      {hf.indegree}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Center: Graph Canvas */}
        <div className="flex-1 relative bg-[#070b14] flex items-center justify-center overflow-hidden">
          <canvas
            ref={canvasRef}
            width={900}
            height={650}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onWheel={handleWheel}
            onClick={handleCanvasClick}
          />

          {/* Legend Overlay */}
          <div className="absolute bottom-4 left-4 bg-[#0f172a]/90 backdrop-blur border border-gray-800 p-2.5 rounded-lg text-[11px] space-y-1.5 shadow-xl">
            <span className="font-semibold text-gray-400 block text-[10px] uppercase">Legend</span>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400"></span>
              <span className="text-gray-300">File</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
              <span className="text-gray-300">Hot file (load-bearing)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
              <span className="text-gray-300">Seed diff file</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
              <span className="text-gray-300">Blast cone (impacted)</span>
            </div>
          </div>
        </div>

        {/* Right Panel: Selected Node & Blast Simulator */}
        <div className="w-80 border-l border-gray-800/80 bg-[#0d1322] flex flex-col shrink-0 p-4 space-y-4 overflow-y-auto">
          {/* Selected Node Details */}
          <div className="bg-[#131c31] border border-gray-800 rounded-xl p-3.5 space-y-2">
            <h3 className="text-xs uppercase font-bold tracking-wider text-gray-400">
              {selectedNode ? 'Selected Module' : 'Nothing Selected'}
            </h3>
            {selectedNode ? (
              <div className="space-y-2 text-xs">
                <div className="font-mono text-sm font-semibold text-white break-all flex items-center gap-1.5">
                  <FileCode size={14} className="text-blue-400 shrink-0" />
                  <span>{selectedNode.path}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-black/30 p-2 rounded border border-gray-800 font-mono">
                  <div>
                    <span className="text-gray-500 block">Importers (In):</span>
                    <span className="text-orange-400 font-bold">{selectedNode.indegree}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block">Imports (Out):</span>
                    <span className="text-cyan-400 font-bold">{selectedNode.outdegree}</span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                Click any node on the graph or a hot file on the left to inspect its neighbors.
              </p>
            )}
          </div>

          {/* Blast a Diff Simulator */}
          <div className="bg-[#131c31] border border-gray-800 rounded-xl p-3.5 flex-1 flex flex-col min-h-0 space-y-2.5">
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-400">
                <Bomb size={14} />
                <span>Blast a Diff</span>
              </div>
              {riskLevel && (
                <span
                  className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                    riskLevel === 'high'
                      ? 'bg-red-950 text-red-300 border-red-700'
                      : riskLevel === 'medium'
                      ? 'bg-yellow-950 text-yellow-300 border-yellow-700'
                      : 'bg-emerald-950 text-emerald-300 border-emerald-700'
                  }`}
                >
                  {riskLevel} risk
                </span>
              )}
            </div>

            <p className="text-[11px] text-gray-400 leading-relaxed">
              Model which files would break if a change introduced a bug. The graph highlights every upstream consumer.
            </p>

            <button
              onClick={() => runBlastSimulation()}
              disabled={calculatingBlast}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-blue-600/80 hover:bg-blue-600 text-xs font-medium text-white rounded-lg transition-colors border border-blue-500/50"
            >
              <GitBranch size={13} />
              <span>{calculatingBlast ? 'Calculating...' : 'Load Working Tree Diff'}</span>
            </button>

            <textarea
              value={diffInput}
              onChange={(e) => setDiffInput(e.target.value)}
              placeholder="Or paste unified git diff here (--- a/file +++ b/file)..."
              rows={4}
              className="w-full bg-[#0b0f19] border border-gray-700 rounded-lg p-2 text-xs font-mono text-gray-200 focus:outline-none focus:border-red-500 resize-none"
            />

            {diffInput && (
              <button
                onClick={() => runBlastSimulation(diffInput)}
                className="w-full py-1.5 bg-red-600/80 hover:bg-red-600 text-xs font-semibold text-white rounded-lg transition-colors"
              >
                Compute Custom Blast
              </button>
            )}

            {/* Blast Results */}
            {blastSummary && (
              <div className="bg-black/40 p-2.5 rounded-lg border border-red-950 text-xs space-y-1.5 overflow-y-auto max-h-48">
                <div className="font-semibold text-red-300 flex items-center gap-1">
                  <AlertTriangle size={13} />
                  <span>Impact Summary</span>
                </div>
                <p className="text-[11px] text-gray-300 leading-normal">{blastSummary}</p>

                {affectedTests.length > 0 && (
                  <div className="pt-1.5 border-t border-gray-800">
                    <span className="text-[10px] uppercase tracking-wider text-purple-400 font-bold block mb-1">
                      Affected Test Suites:
                    </span>
                    <ul className="space-y-0.5 font-mono text-[10px] text-gray-400">
                      {affectedTests.map((t) => (
                        <li key={t} className="truncate">• {t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
