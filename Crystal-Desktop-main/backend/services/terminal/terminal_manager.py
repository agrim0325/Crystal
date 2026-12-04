import uuid
import logging
from typing import Dict, Optional, List, Any
from services.terminal.pty_session import PTYSession

logger = logging.getLogger(__name__)

class TerminalManager:
    """
    Manages multiple interactive terminal sessions and WebSocket streams.
    """

    def __init__(self):
        self.sessions: Dict[str, PTYSession] = {}

    def create_session(
        self,
        session_id: Optional[str] = None,
        cwd: Optional[str] = None,
        shell: Optional[str] = None,
        title: Optional[str] = None,
        rows: int = 24,
        cols: int = 80,
    ) -> PTYSession:
        sid = session_id or str(uuid.uuid4())[:8]
        if sid in self.sessions:
            try:
                self.sessions[sid].kill()
            except Exception:
                pass

        session = PTYSession(
            session_id=sid,
            cwd=cwd,
            shell=shell,
            title=title,
            rows=rows,
            cols=cols,
        )
        self.sessions[sid] = session
        return session

    def get_session(self, session_id: str) -> Optional[PTYSession]:
        return self.sessions.get(session_id)

    def cleanup_dead_sessions(self) -> int:
        """Prune dead sessions to avoid memory/process leaks."""
        dead_ids = [sid for sid, s in self.sessions.items() if not s.is_alive()]
        for sid in dead_ids:
            self.close_session(sid)
        return len(dead_ids)

    def list_sessions(self) -> List[Dict[str, Any]]:
        return [
            {
                "id": sid,
                "title": getattr(session, "title", "Terminal"),
                "shell": getattr(session, "shell", "shell"),
                "is_alive": session.is_alive(),
                "cwd": session.cwd,
            }
            for sid, session in self.sessions.items()
        ]

    def close_session(self, session_id: str):
        session = self.sessions.pop(session_id, None)
        if session:
            try:
                session.kill()
            except Exception as e:
                logger.debug(f"[TerminalManager] Error closing session {session_id}: {e}")

    def close_all(self):
        for sid, session in list(self.sessions.items()):
            try:
                session.kill()
            except Exception:
                pass
        self.sessions.clear()
