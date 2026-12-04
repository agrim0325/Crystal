import ast
import re
from typing import Optional, Dict, Any, List

class CompressedOutlineExtractor:
    """
    Extracts high-signal structural outlines from source files (classes, function signatures,
    exports, docstrings) while suppressing internal function bodies.
    Reduces token consumption by 75-85% when exploring repository architecture.
    """

    @staticmethod
    def extract_python_outline(code: str) -> str:
        """Extract classes, methods, docstrings and signatures from Python source."""
        try:
            tree = ast.parse(code)
        except Exception:
            return CompressedOutlineExtractor._regex_fallback(code)

        lines: List[str] = []

        def get_docstring(node) -> Optional[str]:
            doc = ast.get_docstring(node)
            if doc:
                first_line = doc.strip().split("\n")[0]
                return f'"""{first_line}"""'
            return None

        def format_args(args: ast.arguments) -> str:
            res = []
            for a in args.args:
                ann = f": {ast.unparse(a.annotation)}" if a.annotation else ""
                res.append(f"{a.arg}{ann}")
            return ", ".join(res)

        for node in tree.body:
            if isinstance(node, (ast.Import, ast.ImportFrom)):
                try:
                    lines.append(ast.unparse(node))
                except Exception:
                    pass
            elif isinstance(node, ast.ClassDef):
                bases = f"({', '.join(ast.unparse(b) for b in node.bases)})" if node.bases else ""
                lines.append(f"\nclass {node.name}{bases}:")
                doc = get_docstring(node)
                if doc:
                    lines.append(f"    {doc}")
                for sub in node.body:
                    if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        prefix = "async def " if isinstance(sub, ast.AsyncFunctionDef) else "def "
                        ret = f" -> {ast.unparse(sub.returns)}" if sub.returns else ""
                        lines.append(f"    {prefix}{sub.name}({format_args(sub.args)}){ret}: ...")
                        sub_doc = get_docstring(sub)
                        if sub_doc:
                            lines.append(f"        {sub_doc}")
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                prefix = "async def " if isinstance(node, ast.AsyncFunctionDef) else "def "
                ret = f" -> {ast.unparse(node.returns)}" if node.returns else ""
                lines.append(f"\n{prefix}{node.name}({format_args(node.args)}){ret}: ...")
                doc = get_docstring(node)
                if doc:
                    lines.append(f"    {doc}")

        return "\n".join(lines).strip()

    @staticmethod
    def extract_typescript_outline(code: str) -> str:
        """Extract interfaces, types, classes, functions, and exports from TS/JS source."""
        lines = []
        for line in code.splitlines():
            s = line.strip()
            # Retain imports, exports, interfaces, class definitions, function signatures
            if (
                s.startswith(("import ", "export interface ", "export type ", "interface ", "type "))
                or re.match(r"^(export\s+)?(default\s+)?(async\s+)?function\s+\w+", s)
                or re.match(r"^(export\s+)?(abstract\s+)?class\s+\w+", s)
                or re.match(r"^(export\s+)?const\s+\w+\s*:\s*.*=>", s)
                or re.match(r"^\s*(public|private|protected|async)?\s*\w+\(.*\)\s*(:\s*[\w<>\[\], ]+)?\s*[{;]?", s)
            ):
                if s.endswith("{"):
                    s = s[:-1].strip() + " { ... }"
                lines.append(line[:len(line) - len(line.lstrip())] + s)
        return "\n".join(lines[:300])

    @staticmethod
    def _regex_fallback(code: str) -> str:
        out = []
        for line in code.splitlines():
            if re.match(r"^\s*(def |class |async def |import |from )", line):
                out.append(line)
        return "\n".join(out)

    @classmethod
    def get_outline(cls, file_path: str, content: str) -> str:
        """Get structural outline based on file extension."""
        ext = file_path.lower().split(".")[-1]
        if ext == "py":
            return cls.extract_python_outline(content)
        elif ext in ("ts", "tsx", "js", "jsx"):
            return cls.extract_typescript_outline(content)
        return "\n".join(content.splitlines()[:50])
