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


class OrderAgent:
    def __init__(self, system_prompt: str) -> None:
        self.messages: list[dict] = [{"role": "system", "content": system_prompt}]
        self.checkpoints: list[tuple[str, int]] = []  # internal state: [(label, len(messages))]

    def save_checkpoint(self, label: str) -> int:
        cp_id = len(self.checkpoints)
        self.checkpoints.append((label, len(self.messages)))
        print(f"\n[checkpoint #{cp_id} saved] {label!r} -> message index {len(self.messages)}")
        return cp_id

    def rewind(self, cp_id: int) -> None:
        label, cutoff = self.checkpoints[cp_id]
        dropped = len(self.messages) - cutoff
        del self.messages[cutoff:]           # <-- truncate context back to checkpoint
        del self.checkpoints[cp_id + 1 :]    # <-- keep internal checkpoint list in sync
        print(f"\n[rewind -> checkpoint #{cp_id} {label!r}] dropped {dropped} messages; context now {len(self.messages)} messages")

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
    agent = OrderAgent("You are a concise order support assistant. Customer ID is CUST-42.")
    cp_initial = agent.save_checkpoint("initial")

    # 1. Diagnose the delayed order, then bookmark that clean state
    q1 = "Which of my orders is delayed, and what is the exact reason?"
    print(f"\n>>> USER: {q1}")
    print(f"\n<<< AGENT: {agent.ask(q1)}")
    cp_after_delay = agent.save_checkpoint("after_delay_check")

    # 2. Go down a noisy tangent inspecting two delivered orders (~1,500 tokens of scan logs)
    q2 = "Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered."
    print(f"\n>>> USER (noisy tangent): {q2}")
    print(f"\n<<< AGENT: {agent.ask(q2)}")
    agent.save_checkpoint("after_delivered_tangent")
    print(f"Active checkpoints before rewind: {agent.checkpoints}")

    # 3. Rewind back to `cp_after_delay` -> prove the tangent vanished from memory
    agent.rewind(cp_after_delay)
    print(f"Active checkpoints after rewind:  {agent.checkpoints}")

    q3 = "Which orders have we already inspected in detail in this conversation?"
    print(f"\n>>> USER (branch B from checkpoint #{cp_after_delay}): {q3}")
    print(f"\n<<< AGENT: {agent.ask(q3)}")

    # 4. Rewind to the same checkpoint again (or even #0!) and take the real follow-up branch
    agent.rewind(cp_after_delay)
    q4 = "And when is my USB-C Dock arriving?"
    print(f"\n>>> USER (branch C from checkpoint #{cp_after_delay}): {q4}")
    print(f"\n<<< AGENT: {agent.ask(q4)}")

    print_context(agent.messages, "Final context after branched turn")
    print_summary(agent.messages)


# --- Experiment findings (03_checkpoint_rewind) ---
#
# 1. Checkpoints are just integer offsets:
#    As long as earlier messages aren't mutated, `self.checkpoints` doesn't even need
#    `copy.deepcopy(self.messages)` — storing `len(self.messages)` (`[('initial', 1),
#    ('after_delay_check', 7), ('after_delivered_tangent', 13)]`) is enough.
#
# 2. Keeping agent state and context in sync:
#    `rewind(cp_id)` truncates both `del self.messages[cutoff:]` and
#    `del self.checkpoints[cp_id + 1:]`, dropping abandoned future checkpoints.
#    Branch B immediately proves total amnesia of the 1,300-token ORD-101/ORD-104 tangent.
#
# 3. Tail truncation preserves prefix KV-caching:
#    Notice `cached=1188` on Call #4 (Branch A), Call #7 (Branch B), AND Call #8 (Branch C).
#    Unlike sliding-window eviction (which deletes from the front and busts the cache),
#    rewinding chops the tail — so every branch spawned from checkpoint #1 reuses the
#    exact same cached prefix `[0..6]`.
