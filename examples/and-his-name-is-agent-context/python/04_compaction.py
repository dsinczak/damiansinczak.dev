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

    # Manual `/compact` - distill bloated history into a single message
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
