#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.14"
# dependencies = [
#     "httpx>=0.29.0",
#     "python-dotenv>=1.2.4",
# ]
# ///

import json
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

URL = "https://api.openai.com/v1/chat/completions"
HEADERS = {"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"}
MODEL = "gpt-5.6-luna"


def get_order_status(order_id: str) -> str:
    return f"Order {order_id}: shipped, arrives tomorrow"


TOOLS = {"get_order_status": get_order_status}

TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "get_order_status",
            "description": "Returns the delivery status of an order",
            "parameters": {
                "type": "object",
                "properties": {"order_id": {"type": "string"}},
                "required": ["order_id"],
            },
        },
    }
]

messages = [{"role": "user", "content": "Where is my order 12345?"}]

for turn in range(10):
    response = httpx.post(
        URL,
        headers=HEADERS,
        json={
            "model": MODEL,
            "messages": messages,  # the whole conversation, every single time
            "tools": TOOL_DEFINITIONS,
            "reasoning_effort": "none",  # gpt-5.6 rejects tools with reasoning on this endpoint
        },
        timeout=60,
    ).raise_for_status().json()

    message = response["choices"][0]["message"]
    messages.append(message)

    if not message.get("tool_calls"):
        break

    for call in message["tool_calls"]:
        name = call["function"]["name"]
        args = json.loads(call["function"]["arguments"])
        print(f"-> LLM asks for {name}({args})")

        result = TOOLS[name](**args)
        print(f"<- tool returns {result!r}")

        messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})

print(message["content"])
