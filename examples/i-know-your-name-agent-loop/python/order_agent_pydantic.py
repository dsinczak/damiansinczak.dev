#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.14"
# dependencies = [
#     "pydantic-ai-slim[openai]>=2.79.0",
#     "python-dotenv>=1.2.4",
# ]
# ///

from pathlib import Path

from dotenv import load_dotenv
from pydantic_ai import Agent

load_dotenv(Path(__file__).parent.parent / ".env")

model = "openai:gpt-5.6-luna"

agent = Agent(model)


@agent.tool_plain
def get_order_status(order_id: str) -> str:
    """Returns the delivery status of an order"""
    return f"Order {order_id}: shipped, arrives tomorrow"


answer = agent.run_sync("Where is my order 12345?").output
print(answer)
