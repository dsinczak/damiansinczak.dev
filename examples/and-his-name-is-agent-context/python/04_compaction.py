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

COMPACT_PROMPT = (
    "Do not call any tools. Summarize the conversation so far into concise bullet points "
    "so another assistant turn can continue seamlessly. Preserve all concrete facts discovered: "
    "order IDs, items, statuses, carriers/AWBs, delivery dates/locations, and exact hold reasons. "
    "Drop raw warehouse scan chatter."
)


class OrderAgent:
    def __init__(self, system_prompt: str) -> None:
        self.messages: list[dict] = [{"role": "system", "content": system_prompt}]

    def compact(self) -> None:
        before_count = len(self.messages)
        compact_request = [*self.messages, {"role": "user", "content": COMPACT_PROMPT}]
        response = client.chat.completions.parse(
            model=MODEL,
            messages=compact_request,
            tools=TOOLS,
            parallel_tool_calls=False,
            reasoning_effort="none",
        )
        log_call(compact_request, response)

        summary = response.choices[0].message.content or ""
        # Keep system prompt at [0]; replace the entire history [1:] with one summary message
        self.messages[1:] = [
            {"role": "assistant", "content": f"[Compacted context summary]\n{summary}"}
        ]
        print(f"\n[compact] {before_count} messages -> {len(self.messages)} messages:\n{summary}")

    def ask(self, user_input: str) -> str:
        self.messages.append({"role": "user", "content": user_input})

        for _ in range(10):
            response = client.chat.completions.parse(
                model=MODEL,
                messages=self.messages,
                tools=TOOLS,
                parallel_tool_calls=False,
                reasoning_effort="none",
            )
            log_call(self.messages, response)

            message = response.choices[0].message
            self.messages.append(to_clean_dict(message))

            if not message.tool_calls:
                return message.content or ""

            for call in message.tool_calls:
                result = call.function.parsed_arguments.execute()
                self.messages.append({
                    "role": "tool",
                    "tool_call_id": call.id,
                    "content": result,
                })

        raise RuntimeError("Agent exceeded max iterations")


if __name__ == "__main__":
    agent = OrderAgent(
        "You are a concise order support assistant. Customer ID is CUST-42. "
        "Always look up order details with tools directly without asking confirmation."
    )

    # Accumulate 3 turns full of raw warehouse/carrier JSON logs
    for q in [
        "Which of my orders is delayed, and what is the exact reason?",
        "When is my USB-C Dock arriving?",
        "Where was my Mechanical Keyboard left when it was delivered?",
    ]:
        print(f"\n>>> USER: {q}")
        print(f"\n<<< AGENT: {agent.ask(q)}")

    # Manual `/compact` — distill bloated history into a single message
    print("\n>>> MANUAL /compact TRIGGERED <<<")
    agent.compact()

    # Continue chatting: tiny context, zero tools needed, all key facts intact
    followup = (
        "Write a 3-bullet update for my manager covering: "
        "(1) the delayed monitor's order ID, AWB, and blocker, "
        "(2) when the USB-C dock arrives, and "
        "(3) where the keyboard was delivered."
    )
    print(f"\n>>> USER (post-compaction): {followup}")
    print(f"\n<<< AGENT: {agent.ask(followup)}")

    print_context(agent.messages, "Final context after compaction + follow-up")
    print_summary(agent.messages)


# --- Experiment findings (04_compaction) ---
#
# 1. What compaction actually is:
#    Just one extra LLM call with `[ *self.messages, {"role": "user", "content": COMPACT_PROMPT} ]`
#    followed by a single slice assignment:
#        `self.messages[1:] = [{"role": "assistant", "content": summary}]`
#    Context drops from 15 messages (~2,700 tokens) -> 2 messages, and Call #9 runs at
#    576 prompt tokens (-79%) with zero tool re-fetches while retaining all order IDs,
#    AWBs, dates, and hold reasons across all 3 prior turns.
#
# 2. Side story — Cache-safe compaction (connects directly to Part 1's Harmony format):
#    - Run 1 (omitted `tools=TOOLS`, figuring a plain-text summary doesn't need tool schemas):
#      Call #8 returned `prompt_tokens=1882 (cached=0)`.
#    - Run 2 (passed `tools=TOOLS, tool_choice="none"`):
#      Call #8 still returned `prompt_tokens=2774 (cached=0)`!
#    - Why both wiped out 2,600+ cached tokens:
#      In OpenAI's hidden Harmony prompt template, `# Tools` and the `tool_choice` routing
#      instruction live inside the top-level `system` / `developer` blocks *above*
#      `messages[1..N]`. Changing either parameter mutates the prompt around token ~50 and
#      invalidates the entire KV-cache — making `/compact` up to 4x more expensive than a
#      normal turn on a large 100k-token session!
#    - Run 3 (kept `tools=TOOLS, parallel_tool_calls=False` identical to `ask()` and simply
#      wrote `"Do not call any tools"` in `COMPACT_PROMPT` at the tail):
#      Call #8 jumped to `prompt_tokens=2777 (cached=2681)` — a 96.5% KV-cache hit!
#      Claude Code's engineers call this "cache-safe forked compaction", proven here from
#      first principles in 3 lines.
