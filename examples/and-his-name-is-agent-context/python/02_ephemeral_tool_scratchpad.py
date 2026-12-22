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
