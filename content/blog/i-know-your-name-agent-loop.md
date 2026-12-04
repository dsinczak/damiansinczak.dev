---
title: The Agent Loop - I Know Your Name
description: "Agents aren't magic. Strip away the hype and you find a `while` loop, an HTTP call, and one genuine black box. Let's name it."
publishedAt: 2026-12-15
draft: false
---

> ![What is your name?](./i-know-your-name-agent-loop/dominion_over_you.gif)
>
> _"Your name gives me dominion over you, demon, and I do know your name! You are Valak - the defiler, the profane, the marquis of snakes!"_
>
> Lorraine Warren, _The Conjuring 2_

Name the demon and it loses its power over you. That is the whole idea behind this series.

The world of LLM-based agents is drowning in strange names and acronyms that explain nothing, and that is exactly what makes the whole thing look like magic. But I have always maintained - and I'm not about to change my mind easily - that there is no magic in software engineering. Every mechanism can ultimately be broken down into simple, easily understood components. So, for my own sake and peace of mind, I'm going to do just that, one concept at a time.

> This inquisitive streak used to be my biggest motivator - it's how I got a handle on complex frameworks and systems. Today it seems almost an "anti-pattern": why waste time when an agent can do it for you? It might be a "boomer" attitude, but I simply cannot use a tool without understanding how it works - even when I'm already using it correctly.

This is the first post in my _"calling demons by their names"_ series, and the first demon is the agent itself - specifically its core "loop" mechanism. Along the way we'll look at how we actually communicate with LLMs, to demonstrate - to you and to myself - that the only truly complex element (and the only one beyond our control) is the LLM itself.

## Show yourself

At the moment, there is a vast number of frameworks for building agents. Setting aside implementation details and developer preferences, they all provide us with a similar abstraction. To avoid overcomplicating the code while still providing a representative example, I will use an order management system - a classic, well-worn trope in the IT world. Let's assume our agent has the ability to tell us the status of an order (and, for now, that's all it does). Below are examples in a few different technologies:

:::code-group

```python OpenAI
from agents import Agent, Runner, function_tool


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
```

```python PydanticAI
from pydantic_ai import Agent

agent = Agent(model)


@agent.tool_plain
def get_order_status(order_id: str) -> str:
    """Returns the delivery status of an order"""
    return f"Order {order_id}: shipped, arrives tomorrow"


answer = agent.run_sync("Where is my order 12345?").output
```

```java Spring AI
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.tool.annotation.Tool;

class OrderTools {

    @Tool(description = "Returns the delivery status of an order")
    String getOrderStatus(String orderId) {
        return "Order " + orderId + ": shipped, arrives tomorrow";
    }
}

ChatClient chatClient = ChatClient.builder(chatModel)
        .defaultTools(new OrderTools())
        .build();

String answer = chatClient.prompt()
        .user("Where is my order 12345?")
        .call()
        .content();
```

```java LangChain4j
import dev.langchain4j.agent.tool.Tool;
import dev.langchain4j.service.AiServices;

class OrderTools {

    @Tool("Returns the delivery status of an order")
    String getOrderStatus(String orderId) {
        return "Order " + orderId + ": shipped, arrives tomorrow";
    }
}

interface Assistant {
    String chat(String userMessage);
}

Assistant assistant = AiServices.builder(Assistant.class)
        .chatModel(model)
        .tools(new OrderTools())
        .build();

String answer = assistant.chat("Where is my order 12345?");
```

:::

```mermaid
sequenceDiagram
    participant App as Your code
    participant Agent as Agent (framework)
    participant LLM as LLM provider
    participant Tool as Tool

    App->>Agent: "Where is my order 12345?"
    Agent->>LLM: messages + tool definitions
    LLM-->>Agent: response

    loop while response contains tool calls
        Agent->>Tool: getOrderStatus("12345")
        Tool-->>Agent: "shipped, arrives tomorrow"
        Agent->>LLM: messages + tool call + tool result
        LLM-->>Agent: response
    end

    Agent-->>App: final text answer
```

