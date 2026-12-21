#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.14"
# dependencies = [
#     "openai>=3.74.1",
#     "python-dotenv>=1.2.4",
# ]
# ///

from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI

from helpers import log_call, print_context, print_summary, to_clean_dict
from orders import TOOLS

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
client = OpenAI()
MODEL = "gpt-5.6-luna"


def run_agent_turn(messages: list[dict], user_input: str) -> str:
    messages.append({"role": "user", "content": user_input})
    scratchpad_start = len(messages)  # <-- mark right after user message

    for _ in range(10):
        response = client.chat.completions.parse(
            model=MODEL,
            messages=messages,
            tools=TOOLS,
            parallel_tool_calls=False,
            reasoning_effort="none",
        )
        log_call(messages, response)

        message = response.choices[0].message
        messages.append(to_clean_dict(message))

        if not message.tool_calls:
            removed = len(messages) - 1 - scratchpad_start
            del messages[scratchpad_start:-1]  # <-- drop intermediate tool calls & outputs
            print(f"\n[scratchpad] deleted {removed} intermediate tool messages -> context now {len(messages)} messages")
            return message.content or ""

        for call in message.tool_calls:
            result = call.function.parsed_arguments.execute()
            messages.append({
                "role": "tool",
                "tool_call_id": call.id,
                "content": result,
            })

    raise RuntimeError("Agent exceeded max iterations")


if __name__ == "__main__":
    context: list[dict] = [
        {"role": "system", "content": "You are a concise order support assistant. Customer ID is CUST-42."}
    ]

    for question in [
        "Which of my orders is delayed, and what is the exact reason?",
        "And when is my USB-C Dock arriving?",
    ]:
        print(f"\n>>> USER: {question}")
        answer = run_agent_turn(context, question)
        print(f"\n<<< AGENT: {answer}")

    print_context(context, "Final surviving context")
    print_summary(context)


# --- Experiment findings (01_accumulating_context vs 02_ephemeral_tool_scratchpad) ---
#
# 1. Numbers on the exact same 2 questions:
#    - LLM calls:               5 (in 01)        vs  6 (in 02)
#    - Start of Turn 2:         1,281 tokens     vs  357 tokens
#    - Final surviving context: 11 msgs (~2k tok) vs  5 msgs (~400 tok, -80%)
#    - Total prompt tokens:     5,118            vs  3,941 (-23% already on 2 turns)
#
# 2. The re-fetch trade-off:
#    Wiping Turn 1's tool scratchpad means the agent only remembers what it said out loud
#    in its final answer (ORD-102). When Turn 2 asks about the USB-C Dock, it no longer has
#    Turn 1's ListCustomerOrders JSON in context, so it spends 1 extra call re-fetching it.
#
# 3. Why `parallel_tool_calls=False` is set:
#    With `parallel_tool_calls=True` and trimmed history, the model gambled on Turn 2 by
#    calling `[ListCustomerOrders, GetOrderHistory("ORD-102")]` in parallel (since ORD-102
#    was the only ID visible in context). Getting ~750 tokens of the wrong order's logs back
#    confused the model (at `reasoning_effort="none"`) into claiming tracking for ORD-103
#    was unavailable instead of making one more call.
#
# 4. Prefix KV-cache nuance:
#    In 01, crossing OpenAI's 1,024-token cache floor on Call #3 activated prefix caching
#    (`cached=1188`, `cached=1278` on Calls #4-#5). In 02, pruning dropped the prompt back
#    below 1,024 tokens (`cached=0`). Over 2 turns their billed cost is close; from Turn 3+
#    onward (or on uncached local models), dropping dead tool payloads wins decisively.
