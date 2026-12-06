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

Once we cut through the layers of abstraction (especially in Java libraries), a simple picture emerges:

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

Of course, this example suffers from its own simplicity: we send a query regarding an order's status (along with tool definitions), the LLM asks the agent to execute a tool, the result of that execution is sent back to the LLM, and we then receive the final answer. It is easy to imagine, however, that a problem could be more complex and require the use of a larger number of tools.

If we look at the telemetry (I use the OpenAI API, so in my case it's [https://platform.openai.com/traces](https://platform.openai.com/traces)), we will see clear confirmation of what I've said.

![OpenAI API trace showing agent loop](./i-know-your-name-agent-loop/where_is_my_order_trace.gif)

## By the power of simplicity I compel you

So, since it's that simple, let's do it ourselves, and build an agent that can handle tool calls in a loop until it reaches a final answer (or we will return the latest result if no result is obtained within 10 rounds).

:::aside OpenAI API
Because I happen to have an active subscription to OpenAI, I will base my example on their API - but take my word for it: the APIs from Anthropic, DeepSeek, or other aggregators like OpenRouter are not significantly different. Interestingly, the "Chat Completions" format from OpenAI has unofficially become the standard adopted by most tool providers. It is therefore well worth taking a look at their documentation:

- Repo: [https://github.com/openai/openai-openapi](https://github.com/openai/openai-openapi)
- YAML (raw): [https://raw.githubusercontent.com/openai/openai-openapi/main/openapi.yaml](https://raw.githubusercontent.com/openai/openai-openapi/main/openapi.yaml)
- JSON: [https://github.com/openai/openai-openapi/blob/main/openapi.json](https://github.com/openai/openai-openapi/blob/main/openapi.json)
- Human-readable reference for the endpoint our loop calls: [https://developers.openai.com/api/reference/overview](https://developers.openai.com/api/reference/overview) (Chat Completions → Create)

:::

:::code-group

```python Python
import json, os, httpx

def get_order_status(order_id: str) -> str:
    return f"Order {order_id}: shipped, arrives tomorrow"

TOOLS = {"get_order_status": get_order_status}

TOOL_DEFINITIONS = [{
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
}]

messages = [{"role": "user", "content": "Where is my order 12345?"}]

for turn in range(10):
    response = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
        json={
            "model": "gpt-5.6-luna",
            "messages": messages,  # the whole conversation, every single time
            "tools": TOOL_DEFINITIONS,
            "reasoning_effort": "none",  # gpt-5.6 rejects tools with reasoning on this endpoint
        },
    ).json()

    message = response["choices"][0]["message"]
    messages.append(message)

    if not message.get("tool_calls"):
        break

    for call in message["tool_calls"]:
        args = json.loads(call["function"]["arguments"])
        result = TOOLS[call["function"]["name"]](**args)
        messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})

answer = message["content"]
```

```java Java
import module java.net.http;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

String getOrderStatus(String orderId) {
    return "Order " + orderId + ": shipped, arrives tomorrow";
}

final Map<String, Function<JsonNode, String>> TOOLS = Map.of(
        "get_order_status", args -> getOrderStatus(args.get("order_id").asString()));

final String TOOL_DEFINITIONS = """
        [{
          "type": "function",
          "function": {
            "name": "get_order_status",
            "description": "Returns the delivery status of an order",
            "parameters": {
              "type": "object",
              "properties": { "order_id": { "type": "string" } },
              "required": ["order_id"]
            }
          }
        }]
        """;

void main() throws Exception {
    var http = HttpClient.newHttpClient();
    var json = new ObjectMapper();

    var messages = json.createArrayNode();
    messages.addObject().put("role", "user").put("content", "Where is my order 12345?");

    JsonNode message = null;
    for (int turn = 0; turn < 10; turn++) {
        var body = json.createObjectNode()
                .put("model", "gpt-5.6-luna")
                .put("reasoning_effort", "none"); // gpt-5.6 rejects tools with reasoning on this endpoint
        body.set("messages", messages); // the whole conversation, every single time
        body.set("tools", json.readTree(TOOL_DEFINITIONS));

        var request = HttpRequest.newBuilder(URI.create("https://api.openai.com/v1/chat/completions"))
                .header("Authorization", "Bearer " + System.getenv("OPENAI_API_KEY"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString());

        message = json.readTree(response.body()).at("/choices/0/message");
        messages.add(message);

        if (!message.has("tool_calls")) {
            break;
        }

        for (JsonNode call : message.get("tool_calls")) {
            var args = json.readTree(call.at("/function/arguments").asString());
            var result = TOOLS.get(call.at("/function/name").asString()).apply(args);
            messages.addObject()
                    .put("role", "tool")
                    .put("tool_call_id", call.get("id").asString())
                    .put("content", result);
        }
    }

    String answer = message.get("content").asString();
}
```

:::

The example above, I hope, demonstrates quite clearly - albeit through a trivial case - that there is nothing magical about an agent; it is simply a loop, the construction of an API request, and the appropriate handling of the response. I don’t know about you, but when I first grasped this, I felt quite disappointed (not that I don’t appreciate what agent frameworks accomplish; far from it) by the complete absence of even a tiny sprinkle of magic dust.
