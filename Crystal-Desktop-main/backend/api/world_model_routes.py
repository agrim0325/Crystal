import os
import subprocess
from pathlib import Path
from fastapi import APIRouter, HTTPException, Query, Body
from typing import Dict, Any, List, Optional
from pydantic import BaseModel

from services.world_model.causal_graph import CausalGraphBuilder
from services.world_model.blast_radius import BlastRadiusEngine

router = APIRouter(prefix="/api/world-model", tags=["World Model"])

_builders: Dict[str, CausalGraphBuilder] = {}

def get_builder_for_repo(repo_path: Optional[str] = None) -> CausalGraphBuilder:
    target_path = repo_path or os.getcwd()
    abs_path = str(Path(target_path).resolve())
    if abs_path not in _builders:
        _builders[abs_path] = CausalGraphBuilder(abs_path)
    return _builders[abs_path]

class BlastRequest(BaseModel):
    repo_path: Optional[str] = None
    diff: Optional[str] = None
    files: Optional[List[str]] = None

@router.get("/graph")
async def get_causal_graph(repo_path: Optional[str] = None):
    """Retrieve full causal dependency graph, metrics, and hot files."""
    builder = get_builder_for_repo(repo_path)
    graph_data = builder.build()
    return graph_data

@router.get("/hot-files")
async def get_hot_files(repo_path: Optional[str] = None):
    """Retrieve ranked hot files (highest in-degree)."""
    builder = get_builder_for_repo(repo_path)
    if not builder.files:
        builder.build()
    hot = [
        {"path": n["path"], "name": n["name"], "indegree": n["indegree"]}
        for n in builder.files.values() if n.get("indegree", 0) > 0
    ]
    hot.sort(key=lambda x: x["indegree"], reverse=True)
    return {"hot_files": hot[:50]}

@router.post("/blast-radius")
async def compute_blast_radius(req: BlastRequest):
    """Compute blast radius for a given diff or list of files."""
    builder = get_builder_for_repo(req.repo_path)
    engine = BlastRadiusEngine(builder)

    seeds = req.files or []
    if req.diff:
        diff_files = engine.parse_diff_to_files(req.diff)
        seeds.extend(diff_files)

    if not seeds:
        # Try fetching local git diff if working directory is a git repo
        try:
            cwd = req.repo_path or os.getcwd()
            res = subprocess.run(
                ["git", "diff", "HEAD"],
                cwd=cwd,
                capture_output=True,
                text=True,
                timeout=5,
            )
            if res.returncode == 0 and res.stdout.strip():
                seeds = engine.parse_diff_to_files(res.stdout)
        except Exception:
            pass

    return engine.compute_blast_radius(seeds)
