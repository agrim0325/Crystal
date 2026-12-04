from typing import Dict, Any, Optional

class SpeculativeModelRouter:
    """
    Directs agent actions between speed/cost tier models and frontier reasoning models.
    """

    FAST_MODELS = [
        "gemini-2.0-flash",
        "gemini-2.5-flash",
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
    ]

    FRONTIER_MODELS = [
        "gemini-2.0-pro-exp",
        "gemini-1.5-pro",
        "gpt-4o",
        "claude-3-5-sonnet-20241022",
    ]

    @staticmethod
    def select_model(task_type: str, user_model: Optional[str] = None) -> str:
        """
        Selects optimal model for task:
        - 'outline', 'search', 'test_eval', 'git_query': Fast model
        - 'refactor', 'multi_file_patch', 'planning': Frontier model
        """
        if user_model and user_model not in ("default", "auto", ""):
            return user_model

        if task_type in ("outline", "search", "test_eval", "git_query", "a11y_inspect"):
            return "gemini-2.0-flash"
        return "gemini-2.0-pro-exp"
