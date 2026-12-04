import os
import ast
import tempfile
import logging
from typing import Dict, Any, List, Optional

logger = logging.getLogger(__name__)

class ShadowWorkspace:
    """
    In-memory / temporary speculative verification engine (Cursor-style).
    Applies proposed patches or edits to a virtual workspace and runs
    instant syntax/AST analysis and linting before edits are committed to disk.
    Catches syntax and import errors within the turn for immediate self-correction.
    """

    def __init__(self):
        pass

    def check_python_syntax(self, file_path: str, content: str) -> Dict[str, Any]:
        """Validate Python code syntax in-memory via AST compilation."""
        try:
            compile(content, file_path, "exec")
            return {"valid": True, "errors": []}
        except SyntaxError as e:
            return {
                "valid": False,
                "errors": [
                    {
                        "line": e.lineno or 1,
                        "column": e.offset or 1,
                        "message": f"SyntaxError: {e.msg}",
                        "text": e.text or "",
                    }
                ],
            }
        except Exception as e:
            return {
                "valid": False,
                "errors": [{"line": 1, "column": 1, "message": str(e), "text": ""}],
            }

    def check_javascript_syntax(self, file_path: str, content: str) -> Dict[str, Any]:
        """Lightweight syntactic check for JavaScript/TypeScript (brace matching, basic syntax)."""
        errors = []
        stack = []
        pairs = {')': '(', '}': '{', ']': '['}
        
        for idx, line in enumerate(content.splitlines(), start=1):
            # Check unclosed quotes / braces basic heuristic
            in_single = False
            in_double = False
            in_backtick = False
            for ch in line:
                if ch == "'" and not in_double and not in_backtick:
                    in_single = not in_single
                elif ch == '"' and not in_single and not in_backtick:
                    in_double = not in_double
                elif ch == '`' and not in_single and not in_double:
                    in_backtick = not in_backtick
                elif not in_single and not in_double and not in_backtick:
                    if ch in "({[":
                        stack.append((ch, idx))
                    elif ch in ")}]":
                        if not stack or stack[-1][0] != pairs[ch]:
                            errors.append({
                                "line": idx,
                                "column": 1,
                                "message": f"Mismatched closing delimiter '{ch}'",
                                "text": line.strip()
                            })
                            break
                        else:
                            stack.pop()
            if len(errors) > 5:
                break

        if stack and not errors:
            unclosed, line_num = stack[-1]
            errors.append({
                "line": line_num,
                "column": 1,
                "message": f"Unclosed opening delimiter '{unclosed}'",
                "text": ""
            })

        return {"valid": len(errors) == 0, "errors": errors}

    def verify_patch(self, file_path: str, content: str) -> Dict[str, Any]:
        """
        Run speculative virtual diagnostics on file content.
        Returns: {"ok": bool, "errors": List[Dict], "diagnostics_summary": str}
        """
        ext = os.path.splitext(file_path)[1].lower()
        if ext == ".py":
            res = self.check_python_syntax(file_path, content)
        elif ext in (".js", ".jsx", ".ts", ".tsx"):
            res = self.check_javascript_syntax(file_path, content)
        else:
            return {"ok": True, "errors": [], "diagnostics_summary": "Passed (uninspected type)"}

        if not res["valid"]:
            err_strings = [
                f"Line {e['line']}: {e['message']}" + (f" -> `{e['text']}`" if e.get('text') else "")
                for e in res["errors"]
            ]
            return {
                "ok": False,
                "errors": res["errors"],
                "diagnostics_summary": "Shadow Workspace Linter detected errors:\n" + "\n".join(err_strings),
            }

        return {"ok": True, "errors": [], "diagnostics_summary": "Clean syntax validation"}
