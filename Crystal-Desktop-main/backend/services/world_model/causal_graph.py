import os
import re
import ast
from pathlib import Path
from typing import Dict, Any, List, Set, Tuple, Optional
from collections import defaultdict

IGNORE_DIRS = {
    ".git", ".pytest_cache", "__pycache__", "node_modules", "dist",
    "dist-desktop", "build", "venv", ".env", ".idea", ".vscode", "coverage"
}

SUPPORTED_EXTS = {".py", ".ts", ".tsx", ".js", ".jsx"}

class CausalGraphBuilder:
    """
    Constructs the directed causal dependency graph of a repository.
    Resolves imports across Python and TypeScript/JavaScript, computes in-degree/out-degree,
    and identifies architectural hot files (load-bearing choke points).
    """

    def __init__(self, root_dir: str):
        self.root_path = Path(root_dir).resolve()
        # Adjacency lists
        # outgoing: file -> set of files it imports
        self.outgoing: Dict[str, Set[str]] = defaultdict(set)
        # incoming: file -> set of files that import it (in-degree)
        self.incoming: Dict[str, Set[str]] = defaultdict(set)
        self.files: Dict[str, Dict[str, Any]] = {}
        self.relative_to_root: Dict[str, str] = {} # abs -> rel

    def build(self) -> Dict[str, Any]:
        """Scan workspace and compute full directed graph and metrics."""
        self.outgoing.clear()
        self.incoming.clear()
        self.files.clear()
        self.relative_to_root.clear()

        # 1. Collect all valid files
        for root, dirs, filenames in os.walk(self.root_path):
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS and not d.startswith(".")]
            for f in filenames:
                ext = os.path.splitext(f)[1].lower()
                if ext in SUPPORTED_EXTS:
                    full_p = (Path(root) / f).resolve()
                    rel_p = str(full_p.relative_to(self.root_path)).replace("\\", "/")
                    self.relative_to_root[str(full_p)] = rel_p
                    line_count = 0
                    try:
                        line_count = len(full_p.read_text(encoding="utf-8", errors="ignore").splitlines())
                    except Exception:
                        pass
                    self.files[rel_p] = {
                        "id": rel_p,
                        "name": f,
                        "path": rel_p,
                        "ext": ext,
                        "lines": line_count,
                        "language": "python" if ext == ".py" else "typescript/javascript",
                    }

        # 2. Parse imports for each file
        for rel_p in list(self.files.keys()):
            abs_p = self.root_path / rel_p
            try:
                content = abs_p.read_text(encoding="utf-8", errors="ignore")
                ext = self.files[rel_p]["ext"]
                if ext == ".py":
                    targets = self._resolve_python_imports(rel_p, content)
                else:
                    targets = self._resolve_js_imports(rel_p, content)

                for tgt in targets:
                    if tgt in self.files and tgt != rel_p:
                        self.outgoing[rel_p].add(tgt)
                        self.incoming[tgt].add(rel_p)
            except Exception:
                pass

        # 3. Compute metrics & Hot Files (in-degree ranking)
        nodes = []
        hot_threshold = 5  # Files imported by >= 5 modules are load-bearing hot files

        for rel_p, meta in self.files.items():
            indegree = len(self.incoming[rel_p])
            outdegree = len(self.outgoing[rel_p])
            is_hot = indegree >= hot_threshold
            meta["indegree"] = indegree
            meta["outdegree"] = outdegree
            meta["is_hot"] = is_hot
            nodes.append(meta)

        # Sort nodes: hot files first, then highest indegree
        nodes.sort(key=lambda n: n["indegree"], reverse=True)

        links = []
        for src, targets in self.outgoing.items():
            for tgt in targets:
                links.append({"source": src, "target": tgt})

        hot_files = [
            {"path": n["path"], "name": n["name"], "indegree": n["indegree"]}
            for n in nodes if n["indegree"] > 0
        ]
        hot_files.sort(key=lambda x: x["indegree"], reverse=True)

        return {
            "stats": {
                "total_files": len(nodes),
                "total_edges": len(links),
                "hot_files_count": len([n for n in nodes if n["is_hot"]]),
            },
            "nodes": nodes,
            "links": links,
            "hot_files": hot_files[:30],
        }

    def _resolve_python_imports(self, rel_path: str, content: str) -> Set[str]:
        """Extract and resolve Python imports into repository relative file paths."""
        targets = set()
        try:
            tree = ast.parse(content)
        except Exception:
            return targets

        curr_dir = Path(rel_path).parent

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    tgt = self._resolve_py_module_to_file(alias.name)
                    if tgt:
                        targets.add(tgt)
            elif isinstance(node, ast.ImportFrom):
                mod = node.module or ""
                level = node.level
                if level > 0:
                    # Relative import
                    base = curr_dir
                    for _ in range(level - 1):
                        base = base.parent
                    rel_cand = (base / mod.replace(".", "/")).as_posix()
                    tgt = self._find_py_file(rel_cand)
                    if tgt:
                        targets.add(tgt)
                else:
                    tgt = self._resolve_py_module_to_file(mod)
                    if tgt:
                        targets.add(tgt)
        return targets

    def _resolve_py_module_to_file(self, mod_name: str) -> Optional[str]:
        if not mod_name:
            return None
        path_str = mod_name.replace(".", "/")
        return self._find_py_file(path_str)

    def _find_py_file(self, path_str: str) -> Optional[str]:
        clean = path_str.strip("/")
        # Candidates to match:
        # 1. exact + .py
        # 2. path + /__init__.py
        # 3. backend/ + path + .py
        candidates = [
            f"{clean}.py",
            f"{clean}/__init__.py",
            f"backend/{clean}.py",
            f"backend/{clean}/__init__.py",
        ]
        for c in candidates:
            if c in self.files:
                return c
        return None

    def _resolve_js_imports(self, rel_path: str, content: str) -> Set[str]:
        """Extract and resolve JS/TS relative imports."""
        targets = set()
        pattern = re.compile(r"""(?:import|from|require)\s*\(?['"](\.[^'"]+)['"]\)?""")
        curr_dir = Path(rel_path).parent

        for match in pattern.finditer(content):
            import_str = match.group(1)
            # Resolve relative path
            resolved_p = (curr_dir / import_str).as_posix()
            clean = os.path.normpath(resolved_p).replace("\\", "/")
            if clean.startswith("../"):
                continue

            candidates = [
                clean,
                f"{clean}.ts",
                f"{clean}.tsx",
                f"{clean}.js",
                f"{clean}.jsx",
                f"{clean}/index.ts",
                f"{clean}/index.tsx",
                f"{clean}/index.js",
                f"frontend/src/{clean}.ts",
                f"frontend/src/{clean}.tsx",
            ]
            for c in candidates:
                if c in self.files:
                    targets.add(c)
                    break
        return targets
