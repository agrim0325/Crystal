import pytest
import asyncio
import os
from pathlib import Path

from services.world_model.causal_graph import CausalGraphBuilder
from services.world_model.blast_radius import BlastRadiusEngine
from services.performance.shadow_workspace import ShadowWorkspace
from services.performance.compressed_outline import CompressedOutlineExtractor
from services.performance.tail_buffer import tail_utf8_bytes
from services.performance.model_router import SpeculativeModelRouter
from services.safety.policy_engine import PolicyEngine, RiskTier
from services.mcp.client_manager import MCPClientManager

def test_causal_graph_builder():
    builder = CausalGraphBuilder(os.getcwd())
    data = builder.build()
    assert "stats" in data
    assert "nodes" in data
    assert "links" in data
    assert data["stats"]["total_files"] > 0
    assert data["stats"]["total_edges"] > 0
    assert len(data["hot_files"]) > 0
    # First hot file should have in-degree > 0
    assert data["hot_files"][0]["indegree"] >= 1

def test_blast_radius_engine():
    builder = CausalGraphBuilder(os.getcwd())
    builder.build()
    engine = BlastRadiusEngine(builder)

    # Test with a known file
    res = engine.compute_blast_radius(["backend/services/terminal/pty_session.py"])
    assert "seed_files" in res
    assert "blast_cone" in res
    assert "risk_level" in res
    assert len(res["seed_files"]) >= 1
    # TerminalManager depends on PTYSession, so blast cone should include terminal_manager.py
    assert any("terminal_manager.py" in f for f in res["blast_cone"])

def test_diff_parser():
    builder = CausalGraphBuilder(os.getcwd())
    engine = BlastRadiusEngine(builder)
    sample_diff = """--- a/backend/main.py
+++ b/backend/main.py
@@ -10,3 +10,4 @@
--- a/frontend/src/App.tsx
+++ b/frontend/src/App.tsx
@@ -5,2 +5,3 @@"""
    files = engine.parse_diff_to_files(sample_diff)
    assert "backend/main.py" in files
    assert "frontend/src/App.tsx" in files

def test_shadow_workspace_python():
    sw = ShadowWorkspace()
    valid_code = "def add(a: int, b: int) -> int:\n    return a + b\n"
    res = sw.verify_patch("test.py", valid_code)
    assert res["ok"] is True

    invalid_code = "def broken(:\n    return 42"
    res = sw.verify_patch("test.py", invalid_code)
    assert res["ok"] is False
    assert len(res["errors"]) > 0
    assert "SyntaxError" in res["diagnostics_summary"]

def test_shadow_workspace_javascript():
    sw = ShadowWorkspace()
    valid_code = "function test() { return [1, 2, 3]; }"
    res = sw.verify_patch("test.ts", valid_code)
    assert res["ok"] is True

    invalid_code = "function test() { return [1, 2, 3; }"
    res = sw.verify_patch("test.ts", invalid_code)
    assert res["ok"] is False

def test_compressed_outline():
    python_code = '''
"""Module docstring"""
import os
import sys

class Engine:
    """Core engine class"""
    def __init__(self, name: str):
        self.name = name
        self._init_subsystems()
        self._run_internal_loop()
        print("Complex body logic with 50 lines")

    def run(self, cycles: int) -> bool:
        """Run engine"""
        for i in range(cycles):
            self.step()
        return True

def standalone_helper(x: int) -> int:
    """Helper"""
    return x * 2
'''
    outline = CompressedOutlineExtractor.get_outline("engine.py", python_code)
    assert "class Engine:" in outline
    assert "def run(self, cycles: int) -> bool: ..." in outline
    assert "def standalone_helper(x: int) -> int: ..." in outline
    # Function bodies must be stripped
    assert "self._init_subsystems()" not in outline
    # Token length reduced significantly
    assert len(outline) < len(python_code) * 0.7

def test_tail_utf8_bytes():
    lines = [f"Log line {i}: normal operation ✓" for i in range(200)]
    full_log = "\n".join(lines)
    tailed = tail_utf8_bytes(full_log, max_lines=50, max_bytes=4000)
    assert "Log line 199" in tailed
    assert "Log line 0" not in tailed
    assert "truncated" in tailed

def test_policy_engine_blocking_approval():
    async def _test():
        pe = PolicyEngine(mode="balanced")
        tier, needs_approval, reason = pe.evaluate("terminal_command", {"command": "rm -rf /critical"})
        assert tier == RiskTier.DANGEROUS
        assert needs_approval is True

        action_id = pe.compute_action_id("terminal_command", {"command": "rm -rf /critical"})
        pe.register_pending_approval(action_id, {"command": "rm -rf /critical"})

        # Background task approves after 0.2s
        async def _approve_later():
            await asyncio.sleep(0.2)
            pe.grant_approval(action_id, scope="once")

        asyncio.create_task(_approve_later())
        decision = await pe.wait_for_decision(action_id, timeout=2.0)
        assert decision["approved"] is True

    asyncio.run(_test())

def test_speculative_model_router():
    router = SpeculativeModelRouter()
    fast_model = router.select_model("search")
    assert "flash" in fast_model.lower()

    deep_model = router.select_model("refactor")
    assert "pro" in deep_model.lower() or "sonnet" in deep_model.lower()
