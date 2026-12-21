#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.14"
# dependencies = [
#     "openai-agents>=0.26.2",
#     "python-dotenv>=1.2.4",
# ]
# ///

from pathlib import Path

from agents import Agent, Runner, function_tool
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

model = "gpt-5.6-luna"


@function_tool
def get_order_status(order_id: str) -> str:
    """Returns the delivery status of an order"""
    return f"Order {order_id}: shipped, arrives tomorrow"


agent = Agent(
    name="Order assistant",
    model=model,
    tools=[get_order_status],
)

answer = Runner.run_sync(agent, "Where is my order 12345?").final_output
print(answer)
