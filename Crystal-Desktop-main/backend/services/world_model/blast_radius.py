import re
from typing import Dict, Any, List, Set
from collections import deque
from services.world_model.causal_graph import CausalGraphBuilder

class BlastRadiusEngine:
    """
    Computes the upstream and downstream causal impact cones for code changes.
    Given a git diff or modified files, it traces all modules that transitively depend
    on the modified files, discovers affected test files, and evaluates risk.
    """

    def __init__(self, graph_builder: CausalGraphBuilder):
        self.graph_builder = graph_builder

    def parse_diff_to_files(self, diff_text: str) -> List[str]:
        """Extract modified file paths from a unified git diff."""
        modified = set()
        for line in diff_text.splitlines():
            if line.startswith("+++ b/"):
                p = line[6:].strip().replace("\\", "/")
                modified.add(p)
            elif line.startswith("--- a/"):
                p = line[6:].strip().replace("\\", "/")
                modified.add(p)
        return list(modified)

    def compute_blast_radius(self, seed_files: List[str]) -> Dict[str, Any]:
        """
        Calculate transitive upstream blast cone (importers that could break).
        """
        # Ensure graph is built
        if not self.graph_builder.files:
            self.graph_builder.build()

        matched_seeds = set()
        for sf in seed_files:
            clean = sf.replace("\\", "/").lstrip("/")
            # Match directly or by subpath suffix
            if clean in self.graph_builder.files:
                matched_seeds.add(clean)
            else:
                for k in self.graph_builder.files:
                    if k.endswith(clean) or clean.endswith(k):
                        matched_seeds.add(k)

        # BFS along incoming edges (files that depend on the seed)
        blast_cone: Set[str] = set()
        queue = deque(list(matched_seeds))
        visited = set(matched_seeds)

        while queue:
            curr = queue.popleft()
            importers = self.graph_builder.incoming.get(curr, set())
            for imp in importers:
                if imp not in visited:
                    visited.add(imp)
                    blast_cone.add(imp)
                    queue.append(imp)

        # Discover affected test suites in the blast cone
        affected_tests = [
            f for f in (matched_seeds | blast_cone)
            if "test" in f.lower() or f.endswith(("_test.py", "test_.py", ".test.ts", ".spec.ts"))
        ]

        # Calculate risk score:
        # Based on blast size, hot file presence, and test coverage
        has_hot_file = any(
            self.graph_builder.files.get(f, {}).get("is_hot", False)
            for f in matched_seeds
        )
        total_affected = len(matched_seeds) + len(blast_cone)
        if has_hot_file or total_affected > 15:
            risk_level = "high"
        elif total_affected > 5:
            risk_level = "medium"
        else:
            risk_level = "low"

        return {
            "seed_files": list(matched_seeds),
            "blast_cone": list(blast_cone),
            "total_impacted": total_affected,
            "affected_tests": affected_tests,
            "risk_level": risk_level,
            "has_hot_files": has_hot_file,
            "summary": (
                f"Blast radius: {len(matched_seeds)} seed file(s) -> "
                f"{len(blast_cone)} upstream consumers impacted ({len(affected_tests)} test files). "
                f"Risk: {risk_level.upper()}."
            ),
        }
