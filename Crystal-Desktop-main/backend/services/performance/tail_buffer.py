import sys

def tail_utf8_bytes(raw_text: str, max_lines: int = 150, max_bytes: int = 32000) -> str:
    """
    Reverse-byte UTF-8 safe buffer truncation (OpenCode tail2 pattern).
    Captures the most recent max_lines and max_bytes from compiler/test output
    without splitting multi-byte Unicode characters or losing the critical
    error tracebacks at the end of the log.
    """
    if not raw_text:
        return ""

    encoded = raw_text.encode("utf-8", errors="replace")
    total_bytes = len(encoded)

    if total_bytes <= max_bytes and raw_text.count("\n") <= max_lines:
        return raw_text

    # Start from tail
    start_pos = max(0, total_bytes - max_bytes)

    # UTF-8 continuation byte check: 0x80 to 0xBF (top two bits 10xx xxxx)
    # If starting in the middle of a multibyte sequence, advance to leading byte
    while start_pos < total_bytes and (encoded[start_pos] & 0xC0) == 0x80:
        start_pos += 1

    truncated_chunk = encoded[start_pos:].decode("utf-8", errors="replace")
    lines = truncated_chunk.splitlines()

    if len(lines) > max_lines:
        lines = lines[-max_lines:]
        truncated_chunk = "\n".join(lines)

    header = f"[... output truncated: displaying last {len(lines)} lines / {len(encoded) - start_pos} bytes ...]\n"
    return header + truncated_chunk
