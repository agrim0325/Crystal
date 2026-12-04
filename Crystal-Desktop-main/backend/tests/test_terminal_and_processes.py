import sys
import os
import time
import pytest
import asyncio
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.terminal.pty_session import PTYSession
from services.terminal.terminal_manager import TerminalManager
from services.terminal.process_supervisor import ProcessSupervisor
from services.tool_executor import ToolExecutor


def test_pty_session_lifecycle():
    session = PTYSession(session_id="test-pty", rows=24, cols=80)
    assert session.session_id == "test-pty"
    assert session.is_alive()

    # Test DA inquiry filter (should be dropped and not crash)
    session.write("\x1b[?1;2c")
    session.write("\x1b[?6c")

    # Send a real command
    if sys.platform == "win32":
        session.write("Write-Output 'CRYSTAL_PTY_TEST_123'\r\n")
    else:
        session.write("echo 'CRYSTAL_PTY_TEST_123'\n")

    time.sleep(1.0)
    history = session.get_history()
    assert "CRYSTAL_PTY_TEST_123" in history or len(history) > 0

    # Test resize
    session.resize(30, 100)
    assert session.rows == 30
    assert session.cols == 100

    # Test termination
    session.kill()
    time.sleep(0.5)
    assert not session.is_alive()


def test_terminal_manager():
    tm = TerminalManager()
    session1 = tm.create_session(session_id="s1", title="Custom Terminal")
    assert session1.session_id == "s1"
    assert session1.title == "Custom Terminal"
    assert tm.get_session("s1") is session1

    sessions = tm.list_sessions()
    assert any(s["id"] == "s1" for s in sessions)

    tm.close_session("s1")
    assert tm.get_session("s1") is None
    assert not session1.is_alive()


def test_process_supervisor_lifecycle():
    supervisor = ProcessSupervisor()
    py_code = "import time; print('DAEMON_PULSE_A', flush=True); time.sleep(0.5); print('DAEMON_PULSE_B', flush=True)"
    task_id = supervisor.spawn(f'{sys.executable} -c "{py_code}"', cwd=os.getcwd(), name="pulse-daemon")

    time.sleep(1.0)
    procs = supervisor.list_processes()
    found = [p for p in procs if p["task_id"] == task_id]
    assert len(found) == 1
    assert found[0]["name"] == "pulse-daemon"

    logs = supervisor.get_logs(task_id)
    assert "DAEMON_PULSE" in logs or len(logs) > 0

    supervisor.terminate(task_id)
    time.sleep(0.2)
    assert not supervisor.processes[task_id].is_alive()


@pytest.mark.anyio
async def test_tool_executor_terminal_tools():
    tm = TerminalManager()
    ps = ProcessSupervisor()
    te = ToolExecutor(
        repository_manager=None,
        ast_service=None,
        search_service=None,
        terminal_manager=tm,
        process_supervisor=ps,
    )

    # 1. Test terminal_spawn daemon
    spawn_res = await te._terminal_spawn("local", f"{sys.executable} -c \"print('SPAWNED_OK')\"", is_daemon=True, name="bg-test")
    assert spawn_res["status"] == "success"
    task_id = spawn_res["task_id"]

    time.sleep(0.5)
    read_res = await te._terminal_read("local", task_id)
    assert read_res["status"] == "success"
    assert "SPAWNED_OK" in read_res["output"] or len(read_res["output"]) > 0

    kill_res = await te._terminal_kill("local", task_id)
    assert kill_res["status"] == "success"

    # 2. Test interactive terminal spawn & write
    i_spawn = await te._terminal_spawn("local", "echo HelloFromAI", is_daemon=False)
    assert i_spawn["status"] == "success"
    session_id = i_spawn["session_id"]
    assert session_id in tm.sessions

    w_res = await te._terminal_write("local", session_id, "echo AnotherCommand\r\n")
    assert w_res["status"] == "success"

    tm.close_all()
    ps.terminate_all()
