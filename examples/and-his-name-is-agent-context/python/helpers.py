_call_counter = 0
_total_prompt_tokens = 0


def to_clean_dict(message) -> dict:
    """Convert ParsedChatCompletionMessage into a plain wire-format dict."""
    return message.model_dump(
        exclude_none=True,
        exclude={
            "annotations": True,
            "parsed": True,
            "tool_calls": {"__all__": {"function": {"parsed_arguments"}}},
        },
    )


def describe_message(msg: dict) -> str:
    role = msg["role"]
    if role == "assistant" and msg.get("tool_calls"):
        calls = ", ".join(c["function"]["name"] for c in msg["tool_calls"])
        return f"assistant -> tool_calls([{calls}])"
    if role == "tool":
        preview = msg["content"][:90] + ("..." if len(msg["content"]) > 90 else "")
        return f"tool({msg['tool_call_id'][-6:]}) -> {preview}"
    text = msg.get("content") or ""
    preview = text[:90] + ("..." if len(text) > 90 else "")
    return f"{role}: {preview!r}"


def print_context(messages: list[dict], header: str = "Context") -> None:
    print(f"\n=== {header} ({len(messages)} messages) ===")
    for idx, m in enumerate(messages):
        print(f"  [{idx}] {describe_message(m)}")


def log_call(messages: list[dict], response) -> None:
    global _call_counter, _total_prompt_tokens
    _call_counter += 1
    usage = response.usage
    _total_prompt_tokens += usage.prompt_tokens
    cached = usage.prompt_tokens_details.cached_tokens if usage and usage.prompt_tokens_details else 0
    print(
        f"\n=== LLM Call #{_call_counter} | sending {len(messages)} messages | "
        f"prompt_tokens={usage.prompt_tokens} (cached={cached}), completion_tokens={usage.completion_tokens} ==="
    )
    for idx, m in enumerate(messages):
        print(f"  [{idx}] {describe_message(m)}")


def print_summary(messages: list[dict]) -> None:
    print(
        f"\n--- Summary: final list has {len(messages)} messages, "
        f"and across {_call_counter} calls we shipped {_total_prompt_tokens} prompt tokens total. ---"
    )
