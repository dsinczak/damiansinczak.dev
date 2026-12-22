---
title: And his name is... agent context
description: "Your agent knows nothing, then everything, and then too much. Let's explore context, compaction, and the art of forgetting."
publishedAt: 2026-12-22
draft: false
---

This is another post in my series on "calling demons by their names" (you can find the beginning of the series here: [The Agent Loop - I Know Your Name](i-know-your-name-agent-loop.md)). This time, we will grapple with the most powerful of them all (at least in my opinion): agent context - meaning we'll face the final boss quite early in the series. However, without understanding what "context" truly is, the control we have over it, and the possibilities it opens up, none of the subsequent concepts related to agents will make sense. I invite you to read on - I hope that, by the end, your understanding of the fundamentals of agents will be complete.

![I Am Complete](./and-his-name-is-agent-context/i-am-complete.gif)

To put it somewhat crudely, an agent, in its simplest form, manages an ever-growing collection of messages (alongside its tool definitions) - including the system prompt, user input, LLM responses, and tool calls with their results - shuttled back and forth to the LLM provider within the agent's operational loop. On the other end, the provider flattens the whole request - using its own prompt format (Harmony, the open format of OpenAI's `gpt-oss` models, being the one we can actually peek into) - into a single sequence of tokens, which then undergoes inference. The agent receives the result and takes action based on both the content of that response and its own internal programming. And before the experts pounce on me - yes, this entire simplification is full of omissions and oversimplifications, but it serves to build a mental model that is easy to grasp and can later be expanded upon with further layers of abstraction.

```mermaid
---
config:
  layout: elk
---
flowchart LR
    subgraph Agent["Agent (operational loop)"]
        Act["<b>Agent logic & actions</b><br/>act on response & logic<br/>(run tools or finish)"]
        Context["<b>Growing messages (+ tools)</b><br/>system prompt · user input<br/>LLM responses<br/>tool calls & results"]
        Act -->|append| Context
    end

    subgraph Provider["LLM provider"]
        Format["<b>Provider prompt format</b><br/>flatten into token sequence<br/>(e.g. Harmony)"]
        Inference["<b>Inference</b><br/>generate next response"]
        Format --> Inference
    end

    Context -->|request| Format
    Inference -->|response| Act

    style Agent fill:transparent,stroke:#8b949e,color:#8b949e
    style Provider fill:transparent,stroke:#8b949e,color:#8b949e
```

:::aside Paweł will tell you more about tokens
If you are interested in what happens on the provider's side - how tokenization, embeddings, and the rest of that "black magic" (which I prefer to keep inside a "black box" and treat as such) actually work - I recommend checking out a series of articles by my colleague Paweł Włodarski. He dives deep into the complexities - confronting and demystifying the "demons" at a much lower level of hell - and you can start here:

- [Part 1: Tokenization](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-1-tokenization-from-token-wlodarski-j1vbf/)
- [Part 2: Token Embeddings](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-2-token-embeddings-rise-pawel-wlodarski-nxxpf/)

This read certainly dispels some illusions - suggesting that what awaits us on the other side isn't a sentient Skynet (or, if it is, we have until 2029 to defend ourselves, according to the *Terminator 2* timeline), but rather an incredibly complex, industrial-scale deep neural network (just to be safe, though, don't go mentioning where John Connor is).
:::

## An innocent victim

Before we dive into the agent's code, we need a domain problem to work with. Since I'm not particularly creative in this regard, I'll reuse a veteran of training sessions and tutorials: an order management system. I will present all the examples in two flavors - Python (since the whole world knows it by now) and Java (because I have a soft spot for it) - and I will strive to keep the code in a very similar format so that it can be easily compared.

:::code-group {max-height=520px}

```python Python
TODAY = date.today()

def day(offset: int) -> str:
    return (TODAY + timedelta(days=offset)).isoformat()

def _telemetry_noise(start_offset: int, hub: str, awb: str) -> list[dict]:
    """Realistic carrier/WMS scan chatter that bloats raw API payloads in real systems."""
    scans = []
    stages = [
        ("08:05", "WMS_ALLOCATED", f"Inventory reserved in zone B-{abs(start_offset)}4, bin 12A"),
        ("09:12", "PICK_COMPLETE", "Picked by operator OP-4412; barcode verified"),
        ("10:03", "PACK_AUDIT", "Automated dimensioner scan: carton integrity OK, shock-sensor armed"),
        ("11:18", "LABEL_GENERATED", f"Carrier label printed (AWB {awb}, service=INTL_PRIORITY)"),
        ("13:40", "DOCK_STAGED", f"Loaded onto cage CAGE-882 at outbound gate 7 ({hub})"),
        ("16:25", "LINEHAUL_DEPART", f"Departed origin fulfillment center toward {hub} sortation facility"),
        ("19:50", "HUB_INBOUND_SCAN", f"X-ray & automated sortation belt pass #1 at {hub}"),
        ("21:15", "TELEMETRY_PING", "Pallet temp=18.4C, humidity=41%, shock_g=0.2 (within SLA)"),
        ("23:05", "MANIFEST_SYNC", f"EDI 214 status message acknowledged by broker gateway ({awb})"),
    ]
    for idx, (clock, code, detail) in enumerate(stages):
        d = day(start_offset + (idx // 5))
        scans.append({"ts": f"{d}T{clock}:00Z", "code": code, "hub": hub, "detail": detail})
    return scans

ORDERS = {
    "ORD-101": {
        "item": "Mechanical Keyboard",
        "status": "delivered",
        "carrier": {"name": "DHL Express", "awb": "DHL-88492011", "weight_kg": 1.1, "incoterms": "DDP"},
        "events": [
            *_telemetry_noise(-5, "Warsaw-Hub", "DHL-88492011"),
            {"ts": f"{day(-3)}T14:05:00Z", "code": "DELIVERED", "hub": "Destination", "detail": "Signed at front desk"},
        ],
    },
    "ORD-102": {
        "item": "27-inch Monitor",
        "status": "delayed",
        "carrier": {"name": "FedEx Freight", "awb": "FDX-99201445", "weight_kg": 6.4, "incoterms": "DAP"},
        "events": [
            *_telemetry_noise(-5, "Leipzig-Customs-Gateway", "FDX-99201445"),
            {
                "ts": f"{day(-3)}T22:15:00Z",
                "code": "CUSTOMS_ARRIVAL",
                "hub": "Leipzig-Customs-Gateway",
                "detail": "Entered bonded warehouse pending import clearance",
            },
            {
                "ts": f"{day(-2)}T08:30:00Z",
                "code": "CUSTOMS_HOLD",
                "hub": "Leipzig-Customs-Gateway",
                "detail": "HOLD: commercial invoice missing buyer tax ID (EORI/NIP)",
            },
        ],
    },
    "ORD-103": {
        "item": "USB-C Dock",
        "status": "shipped",
        "carrier": {"name": "UPS", "awb": "1Z999AA10123456784", "weight_kg": 0.4, "incoterms": "DDP"},
        "events": [
            *_telemetry_noise(-2, "Poznan-Sort", "1Z999AA10123456784"),
            {
                "ts": f"{day(0)}T07:45:00Z",
                "code": "IN_TRANSIT_LOCAL",
                "hub": "Local-Depot",
                "detail": f"Out on shuttle to local delivery depot; scheduled delivery: {day(1)}",
            },
        ],
    },
    "ORD-104": {
        "item": "Ergonomic Mouse",
        "status": "delivered",
        "carrier": {"name": "InPost", "awb": "INP-55301922", "weight_kg": 0.3, "incoterms": "DDP"},
        "events": [
            *_telemetry_noise(-6, "Lodz-Central", "INP-55301922"),
            {"ts": f"{day(-4)}T11:20:00Z", "code": "DELIVERED", "hub": "Parcel-Locker", "detail": "Collected by recipient"},
        ],
    },
    "ORD-105": {
        "item": "Webcam 4K",
        "status": "processing",
        "carrier": {"name": "DHL Express", "awb": "DHL-88499902", "weight_kg": 0.5, "incoterms": "DDP"},
        "events": _telemetry_noise(-1, "Warsaw-Hub", "DHL-88499902")[:4],
    },
}

class ListCustomerOrders(BaseModel):
    """Lists recent orders (id, item, high-level status) for a customer."""

    customer_id: str = Field(description="Customer identifier, e.g. CUST-42")

    def execute(self) -> str:
        return json.dumps(
            [{"order_id": oid, "item": data["item"], "status": data["status"]} for oid, data in ORDERS.items()]
        )

class GetOrderHistory(BaseModel):
    """Returns full shipping event history for a specific order_id."""

    order_id: str = Field(description="Order identifier, e.g. ORD-102")

    def execute(self) -> str:
        order = ORDERS.get(self.order_id)
        if not order:
            return json.dumps({"error": f"Unknown order {self.order_id}"})
        return json.dumps({"order_id": self.order_id, **order})

TOOLS = [
    openai.pydantic_function_tool(ListCustomerOrders),
    openai.pydantic_function_tool(GetOrderHistory),
]
```

```java Java
public final class Orders {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final LocalDate TODAY = LocalDate.now();

    public record Carrier(String name, String awb, double weightKg, String incoterms) {}
    public record ScanEvent(String ts, String code, String hub, String detail) {}
    public record Order(String orderId, String item, String status, Carrier carrier, List<ScanEvent> events) {}
    public record OrderSummary(String orderId, String item, String status) {}
    private static final Map<String, Order> ORDERS = buildOrders();

    private static String day(int offset) {
        return TODAY.plusDays(offset).toString();
    }

    private static List<ScanEvent> telemetryNoise(int startOffset, String hub, String awb) {
        record Stage(String clock, String code, String detail) {}
        var stages = List.of(
                new Stage("08:05", "WMS_ALLOCATED", "Inventory reserved in zone B-" + Math.abs(startOffset) + "4, bin 12A"),
                new Stage("09:12", "PICK_COMPLETE", "Picked by operator OP-4412; barcode verified"),
                new Stage("10:03", "PACK_AUDIT", "Automated dimensioner scan: carton integrity OK, shock-sensor armed"),
                new Stage("11:18", "LABEL_GENERATED", "Carrier label printed (AWB " + awb + ", service=INTL_PRIORITY)"),
                new Stage("13:40", "DOCK_STAGED", "Loaded onto cage CAGE-882 at outbound gate 7 (" + hub + ")"),
                new Stage("16:25", "LINEHAUL_DEPART", "Departed origin fulfillment center toward " + hub + " sortation facility"),
                new Stage("19:50", "HUB_INBOUND_SCAN", "X-ray & automated sortation belt pass #1 at " + hub),
                new Stage("21:15", "TELEMETRY_PING", "Pallet temp=18.4C, humidity=41%, shock_g=0.2 (within SLA)"),
                new Stage("23:05", "MANIFEST_SYNC", "EDI 214 status message acknowledged by broker gateway (" + awb + ")"));

        var scans = new ArrayList<ScanEvent>(stages.size() + 2);
        for (int i = 0; i < stages.size(); i++) {
            var s = stages.get(i);
            String d = day(startOffset + (i / 5));
            scans.add(new ScanEvent(d + "T" + s.clock() + ":00Z", s.code(), hub, s.detail()));
        }
        return scans;
    }

    private static List<ScanEvent> withTail(List<ScanEvent> base, ScanEvent... extra) {
        var all = new ArrayList<>(base);
        all.addAll(List.of(extra));
        return List.copyOf(all);
    }

    private static Map<String, Order> buildOrders() {
        var map = new LinkedHashMap<String, Order>();
        map.put("ORD-101", new Order(
                "ORD-101",
                "Mechanical Keyboard",
                "delivered",
                new Carrier("DHL Express", "DHL-88492011", 1.1, "DDP"),
                withTail(
                        telemetryNoise(-5, "Warsaw-Hub", "DHL-88492011"),
                        new ScanEvent(day(-3) + "T14:05:00Z", "DELIVERED", "Destination", "Signed at front desk"))));
        map.put("ORD-102", new Order(
                "ORD-102",
                "27-inch Monitor",
                "delayed",
                new Carrier("FedEx Freight", "FDX-99201445", 6.4, "DAP"),
                withTail(
                        telemetryNoise(-5, "Leipzig-Customs-Gateway", "FDX-99201445"),
                        new ScanEvent(day(-3) + "T22:15:00Z", "CUSTOMS_ARRIVAL", "Leipzig-Customs-Gateway",
                                "Entered bonded warehouse pending import clearance"),
                        new ScanEvent(day(-2) + "T08:30:00Z", "CUSTOMS_HOLD", "Leipzig-Customs-Gateway",
                                "HOLD: commercial invoice missing buyer tax ID (EORI/NIP)"))));
        map.put("ORD-103", new Order(
                "ORD-103",
                "USB-C Dock",
                "shipped",
                new Carrier("UPS", "1Z999AA10123456784", 0.4, "DDP"),
                withTail(
                        telemetryNoise(-2, "Poznan-Sort", "1Z999AA10123456784"),
                        new ScanEvent(day(0) + "T07:45:00Z", "IN_TRANSIT_LOCAL", "Local-Depot",
                                "Out on shuttle to local delivery depot; scheduled delivery: " + day(1)))));
        map.put("ORD-104", new Order(
                "ORD-104",
                "Ergonomic Mouse",
                "delivered",
                new Carrier("InPost", "INP-55301922", 0.3, "DDP"),
                withTail(
                        telemetryNoise(-6, "Lodz-Central", "INP-55301922"),
                        new ScanEvent(day(-4) + "T11:20:00Z", "DELIVERED", "Parcel-Locker", "Collected by recipient"))));
        map.put("ORD-105", new Order(
                "ORD-105",
                "Webcam 4K",
                "processing",
                new Carrier("DHL Express", "DHL-88499902", 0.5, "DDP"),
                telemetryNoise(-1, "Warsaw-Hub", "DHL-88499902").subList(0, 4)));
        return Collections.unmodifiableMap(map);
    }

    private static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON serialization failed", e);
        }
    }

    public sealed interface OrderTool permits ListCustomerOrders, GetOrderHistory {
        String execute();
    }

    @JsonClassDescription("Lists recent orders (id, item, high-level status) for a customer.")
    public record ListCustomerOrders(
            @JsonPropertyDescription("Customer identifier, e.g. CUST-42")
            String customerId) implements OrderTool {

        @Override
        public String execute() {
            var summaries = ORDERS.values().stream()
                    .map(o -> new OrderSummary(o.orderId(), o.item(), o.status()))
                    .toList();
            return toJson(summaries);
        }
    }

    @JsonClassDescription("Returns full shipping event history for a specific orderId.")
    public record GetOrderHistory(
            @JsonPropertyDescription("Order identifier, e.g. ORD-102")
            String orderId) implements OrderTool {

        @Override
        public String execute() {
            Order order = ORDERS.get(orderId);
            if (order == null) {
                return toJson(Map.of("error", "Unknown order " + orderId));
            }
            return toJson(order);
        }
    }

    public static ChatCompletionCreateParams.Builder registerTools(ChatCompletionCreateParams.Builder builder) {
        return builder.addTool(ListCustomerOrders.class)
                .addTool(GetOrderHistory.class);
    }

    public static String execute(ChatCompletionMessageToolCall toolCall) {
        var fn = toolCall.asFunction().functionOrThrow();
        OrderTool command = switch (fn.nameOrThrow()) {
            case "ListCustomerOrders" -> fn.arguments(ListCustomerOrders.class);
            case "GetOrderHistory" -> fn.arguments(GetOrderHistory.class);
            default -> throw new IllegalArgumentException("Unknown tool: " + fn.nameOrThrow());
        };
        return command.execute();
    }
}
```

:::

This is a simple order "system" that allows us to retrieve a list of orders as well as the history of a specific order (both actions are defined as tools that our agent can use). The payloads are intentionally bloated so that the JSON returned by tools visibly inflates the context sent to the LLM.

You can find the full working source [here](https://github.com/dsinczak/damiansinczak.dev/tree/main/examples/and-his-name-is-agent-context) in my GitHub repository. Each example is self-contained and easy to run locally.

## The demon of gluttony, Beelzebub

Now that we have someone to pick on, let's take a look at how context is accumulated:

:::code-group

```python Python
def run_agent_turn(messages: list[dict], user_input: str) -> str:
    messages.append({"role": "user", "content": user_input})

    for _ in range(10):
        response = client.chat.completions.parse(
            model=MODEL,
            messages=messages,  # <-- sent in FULL every single time
            tools=TOOLS,
            parallel_tool_calls=False,
            reasoning_effort="none",
        )
        log_call(messages, response)

        message = response.choices[0].message
        messages.append(to_clean_dict(message))

        if not message.tool_calls:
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
    # The entire "agent memory" is just this Python list:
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

    print_summary(context)
```

```java Java
String runAgentTurn(OpenAIClient client, List<ChatCompletionMessageParam> messages, String userInput) {
    messages.add(Helpers.userMessage(userInput));

    for (int step = 0; step < 10; step++) {
        var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                .model(MODEL)
                .messages(messages) // <-- entire List<ChatCompletionMessageParam> sent every call
                .parallelToolCalls(false)
                .reasoningEffort(ReasoningEffort.NONE)
                .build();

        var response = client.chat().completions().create(params);
        Helpers.logCall(messages, response);

        var message = response.choicesOrThrow().getFirst().messageOrThrow();
        messages.add(Helpers.assistantMessage(message));

        var toolCalls = message.toolCalls().orElse(List.of());
        if (toolCalls.isEmpty()) {
            return message.content().orElse("");
        }

        for (var call : toolCalls) {
            String result = Orders.execute(call);
            messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
        }
    }

    throw new IllegalStateException("Agent exceeded max iterations");
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    // The entire "agent memory" is just a standard java.util.ArrayList:
    var context = new ArrayList<ChatCompletionMessageParam>();
    context.add(Helpers.systemMessage("You are a concise order support assistant. Customer ID is CUST-42."));

    for (String question : List.of(
            "Which of my orders is delayed, and what is the exact reason?",
            "And when is my USB-C Dock arriving?")) {
        IO.println("\n>>> USER: " + question);
        String answer = runAgentTurn(client, context, question);
        IO.println("\n<<< AGENT: " + answer);
    }

    Helpers.printSummary(context);
}

```

:::

Now, once we set these little demons of ours in motion, we will see something like this in the logs:

:::code-group {max-height=600px}

```text Python agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=266 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=423 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Wn5YYx) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1191 (cached=1188), completion_tokens=62 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Wn5YYx) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(yHJ0V7) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...

<<< AGENT: Your delayed order is **ORD-102 — 27-inch Monitor**.

**Exact reason:** Customs placed it on hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**. It is currently in a bonded warehouse at the Leipzig Customs Gateway pending import clearance.

>>> USER: And when is my USB-C Dock arriving?

=== LLM Call #4 | sending 8 messages | prompt_tokens=1269 (cached=1188), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Wn5YYx) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(yHJ0V7) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** Customs placed it ...'
  [7] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1945 (cached=1266), completion_tokens=54 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Wn5YYx) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(yHJ0V7) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** Customs placed it ...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(CJB1yV) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...

<<< AGENT: Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 22, 2026**. It’s currently in transit to the local delivery depot via UPS.

Tracking number: **1Z999AA10123456784**

--- Summary: final list has 11 messages, and across 5 calls we shipped 5094 prompt tokens total. ---
```

```text Java agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=219 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=347 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(JAFpHA) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1013 (cached=0), completion_tokens=69 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(JAFpHA) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(v4zpJc) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...

<<< AGENT: Your delayed order is **ORD-102 — 27-inch Monitor**.

**Exact reason:** FedEx Freight placed it on a customs hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**. It is currently in a bonded warehouse at **Leipzig-Customs-Gateway**.

>>> USER: And when is my USB-C Dock arriving?

=== LLM Call #4 | sending 8 messages | prompt_tokens=1098 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(JAFpHA) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(v4zpJc) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1680 (cached=1095), completion_tokens=42 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(JAFpHA) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(v4zpJc) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(xJPGKl) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...

<<< AGENT: Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 22, 2026**. It’s currently in transit to the local delivery depot via UPS.

--- Summary: final list has 11 messages, and across 5 calls we shipped 4357 prompt tokens total. ---
```

:::

Such a conversation can, of course, last much longer; a client might ask the agent about other orders and their specific details, or issue new tasks related to them. The agent itself might utilize a broader array of tools - perhaps via MCP - accessing skills, logs, or whatever else is necessary to address the client's needs. We cannot predict what might unfold, nor do we know what the client might request or what tools the agent might employ in response; however, we do know that every subsequent interaction adds another piece to the message history - a list that is sent to the LLM, over and over again, within a loop. Thus, the analogy to a "gluttonous demon" in the section title is not entirely unfounded. The agent will continue to accumulate messages until it eventually exceeds the context window (maximum token limit) the LLM can handle, effectively tearing itself to shreds... well, perhaps not quite - in reality, we would simply receive an error code from the provider's API.

Of course, before our "demon" becomes overstuffed, it will also start to lose its wits. Without going into too much detail (as that's a topic for another post), the more tokens we feed into it, the higher the probability that its responses will become less accurate. The collective wisdom of LLM users online has empirically determined that a 40% utilization of the context window is the "sweet spot". Beyond this point, people notice a progressive degradation in the quality of the responses (I recommend searching Google for phrases like `"context window" "40%" budget OR cap OR threshold LLM agent` if you'd like to learn more).

:::aside Why did Python eat ~740 more tokens than Java?
If you compare the two summary lines, you might notice something odd: same model, same two questions, same 5 calls, same 11 messages - yet Python shipped **5,094** prompt tokens while Java shipped **4,357** (about **17% more**). Two invisible serialization details are to blame:

- **Tool schema metadata (`Call #1`: `266` vs `219` tokens).** Before a single tool even runs, Pydantic's JSON Schema generator emits extra metadata (like `"title"` fields on models and properties) that the Java SDK's Jackson generator leaves out. That is `+47` tokens on Call #1, paid on all 5 calls (`235` tokens total) just for having the tools registered.
- **Whitespace in `json.dumps()` (`~500` tokens across Calls #2-#5).** Look at message `[3]` in both logs: Python's `json.dumps()` defaults to `separators=(", ", ": ")` (putting spaces after every comma and colon), whereas Jackson's `writeValueAsString()` emits compact JSON with zero whitespace.

In a normal REST service, nobody cares about a few dozen extra spaces in a JSON payload. Inside an accumulating agent loop, **every stray space in a tool result stays in `messages` and gets rebilled on every turn that follows**. Passing `separators=(",", ":")` to `json.dumps()` is a free discount on JSON-heavy Python tools.

_* This aside explanation was generated for you by Gemini 4 Carbon._
:::

## Let the exorcism begin

Hopefully, your imagination is already telling you that "with this kind of power, you can do anything" (for better or for worse). In the examples below, I'll show you how we can play with context in practice. I'm not reinventing the wheel here; rather, I'll highlight a few existing mechanisms you've likely already run into if you work with AI agents.

This, however, is my goal: I want you to walk away with a sense of agency and simplicity. An agent is not a magician, nor is it some advanced, sci-fi-style technology; in reality, it is just fairly simple code combined with a number of clever tricks for working with LLMs. I don't mean to diminish the work of those who build these agents - I suspect that discovering some of these optimization methods required a great deal of experimentation and genuine creativity on their part. Nevertheless, the hype surrounding this technology has grown so immense that breaking these concepts down into their fundamental components gives me peace of mind and helps me sleep better, knowing none of it is beyond my grasp. Plus, understanding the principles behind these techniques helps us get more out of the tools built on top of them. Even if you don't plan on building agents yourself, knowing how they work under the hood will help you use them more effectively.

### Ephemeral tool invocations

When an agent invokes tools, it can generate a massive amount of data. Much of this data may actually be superfluous for the remainder of the conversation - or, worse, it could negatively impact the quality of the results we obtain. Given this, perhaps we don't need to feed entire JSON objects - which, as in our deliberately bloated example, can be enormous - into the LLM every single time. What we can do instead is treat tool activity within a single turn as a temporary scratchpad: let the LLM inspect the raw outputs while working out its answer, then delete both the tool-call requests and their results as soon as the final response is ready. Only the user's question and the agent's final answer survive into the next turn:

:::code-group

```python Python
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
```

```java Java
String runAgentTurn(OpenAIClient client, List<ChatCompletionMessageParam> messages, String userInput) {
    messages.add(Helpers.userMessage(userInput));
    int scratchpadStart = messages.size(); // <-- mark right after user message

    for (int step = 0; step < 10; step++) {
        var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                .model(MODEL)
                .messages(messages)
                .parallelToolCalls(false)
                .reasoningEffort(ReasoningEffort.NONE)
                .build();

        var response = client.chat().completions().create(params);
        Helpers.logCall(messages, response);

        var message = response.choicesOrThrow().getFirst().messageOrThrow();
        messages.add(Helpers.assistantMessage(message));

        var toolCalls = message.toolCalls().orElse(List.of());
        if (toolCalls.isEmpty()) {
            // Idiomatic JDK in-place range removal: clear intermediate tool calls & outputs
            var scratchpad = messages.subList(scratchpadStart, messages.size() - 1);
            int removed = scratchpad.size();
            scratchpad.clear();
            IO.println("\n[scratchpad] cleared " + removed
                    + " intermediate tool messages -> context now " + messages.size() + " messages");
            return message.content().orElse("");
        }

        for (var call : toolCalls) {
            String result = Orders.execute(call);
            messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
        }
    }

    throw new IllegalStateException("Agent exceeded max iterations");
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    var context = new ArrayList<ChatCompletionMessageParam>();
    context.add(Helpers.systemMessage("You are a concise order support assistant. Customer ID is CUST-42."));

    for (String question : List.of(
            "Which of my orders is delayed, and what is the exact reason?",
            "And when is my USB-C Dock arriving?")) {
        IO.println("\n>>> USER: " + question);
        String answer = runAgentTurn(client, context, question);
        IO.println("\n<<< AGENT: " + answer);
    }

    Helpers.printContext(context, "Final surviving context");
    Helpers.printSummary(context);
}
```

:::

Now, when we run the agent, the results might surprise you: it still answers both questions accurately, while none of the intermediate tool calls or their bulky outputs linger in the context for subsequent turns:

:::code-group {max-height=600px}

```text Python agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=266 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=423 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(k8AdSP) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1191 (cached=0), completion_tokens=79 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(k8AdSP) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(4q3YF6) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...

[scratchpad] deleted 4 intermediate tool messages -> context now 3 messages

<<< AGENT: Your delayed order is:

- **ORD-102 — 27-inch Monitor**
- **Exact reason:** Customs placed it on hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**.
- **Location:** Leipzig-Customs-Gateway bonded warehouse
- **Carrier:** FedEx Freight (AWB **FDX-99201445**)

>>> USER: And when is my USB-C Dock arriving?

=== LLM Call #4 | sending 4 messages | prompt_tokens=361 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [3] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #5 | sending 6 messages | prompt_tokens=518 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant -> tool_calls([ListCustomerOrders])
  [5] tool(urRWSE) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...

=== LLM Call #6 | sending 8 messages | prompt_tokens=1194 (cached=0), completion_tokens=42 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant -> tool_calls([ListCustomerOrders])
  [5] tool(urRWSE) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [6] assistant -> tool_calls([GetOrderHistory])
  [7] tool(GWJ2YC) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...

[scratchpad] deleted 4 intermediate tool messages -> context now 5 messages

<<< AGENT: Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s currently out for transfer to the local delivery depot via UPS.

=== Final surviving context (5 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant: 'Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s curren...'

--- Summary: final list has 5 messages, and across 6 calls we shipped 3953 prompt tokens total. ---
```

```text Java agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=219 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=347 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Bwsn5h) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1013 (cached=0), completion_tokens=47 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(Bwsn5h) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(bfC2aV) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...

[scratchpad] cleared 4 intermediate tool messages -> context now 3 messages

<<< AGENT: Your delayed order is **ORD-102 — 27-inch Monitor**.

**Exact reason:** It is being held in customs because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**.

>>> USER: And when is my USB-C Dock arriving?

=== LLM Call #4 | sending 4 messages | prompt_tokens=282 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** It is being held...'
  [3] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #5 | sending 6 messages | prompt_tokens=410 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** It is being held...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant -> tool_calls([ListCustomerOrders])
  [5] tool(7d3V0i) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #6 | sending 8 messages | prompt_tokens=992 (cached=0), completion_tokens=43 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** It is being held...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant -> tool_calls([ListCustomerOrders])
  [5] tool(7d3V0i) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [6] assistant -> tool_calls([GetOrderHistory])
  [7] tool(exLqEM) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...

[scratchpad] cleared 4 intermediate tool messages -> context now 5 messages

<<< AGENT: Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s currently out on a shuttle to the local delivery depot with UPS.

=== Final surviving context (5 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** It is being held...'
  [3] user: 'And when is my USB-C Dock arriving?'
  [4] assistant: 'Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s curren...'

--- Summary: final list has 5 messages, and across 6 calls we shipped 3263 prompt tokens total. ---
```

:::

What we can easily observe here, just by comparing these logs against our first run, comes down to a few clear trade-offs:

- **The surviving context stays lean (`11` messages down to `5`).** Once each turn finishes, only the `system` prompt, the `user` questions, and the final `assistant` replies remain - none of the bulky warehouse scan JSON carries over to clutter future turns.
- **Turn 2 starts over 70% lighter, cutting total prompt tokens by ~22-25%.** Look at `Call #4`, where the second question begins: `361` tokens instead of `1,269` in Python (`282` vs `1,098` in Java), bringing the two-turn total down from `5,094` to `3,953` tokens in Python (`4,357` to `3,263` in Java) - savings that compound with every subsequent turn.
- **Forgetting has a price (`6` LLM calls instead of `5`).** Because the agent wiped Turn 1's scratchpad, it only remembers what it said out loud in its first answer (`ORD-102`). When Turn 2 asks about the USB-C Dock, it no longer has the order list in context and spends one extra round-trip calling `ListCustomerOrders` again (`Call #5`) to rediscover `ORD-103`.

:::aside Don't orphan your tool calls
Notice that each scratchpad cleanup removed `4` messages - two `assistant -> tool_calls` requests **and** their two matching `tool` responses. Provider APIs (OpenAI, Anthropic, and friends) strictly validate message ordering and `tool_call_id` pairing on every single request. If you try to save tokens by deleting only the heavy `tool` JSON message while leaving the `assistant` tool call behind (or vice versa), the very next LLM call will blow up with an HTTP `400 Bad Request` (`"An assistant message with 'tool_calls' must be followed by tool messages responding to each 'tool_call_id'"`). If you ever want the agent to remember *which* tool it called without paying for the massive payload, keep both messages in the list and overwrite the `tool` message's `content` with a tiny placeholder like `"[output omitted]"`.
:::

### Rewinding context to a checkpoint

Most advanced agents, in addition to having a context and the rules that govern it, also possess an internal state that - to a greater or lesser extent - assists them in their current tasks. This could take the form of an internal memory, such as a to-do list, from which the agent crosses off completed tasks one by one. Or it could be an operating mode flag (`plan` vs `edit`), a session permission allowlist, or a ledger of files the agent has already read (and their timestamps) so it doesn't blindly overwrite edits you just made in your IDE. Another feature that caught my interest (which I first encountered in GitHub Copilot) is the checkpoint mechanism, a simplified version of which we will now implement:

:::code-group

```python Python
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
```

```java Java
record Checkpoint(String label, int messageIndex) {}

class OrderAgent {
    private static final String MODEL = "gpt-5.6-luna";

    private final OpenAIClient client;
    private final List<ChatCompletionMessageParam> messages = new ArrayList<>();
    private final List<Checkpoint> checkpoints = new ArrayList<>();

    OrderAgent(OpenAIClient client, String systemPrompt) {
        this.client = client;
        this.messages.add(Helpers.systemMessage(systemPrompt));
    }

    List<ChatCompletionMessageParam> messages() {
        return messages;
    }

    List<Checkpoint> checkpoints() {
        return List.copyOf(checkpoints);
    }

    int saveCheckpoint(String label) {
        int cpId = checkpoints.size();
        checkpoints.add(new Checkpoint(label, messages.size()));
        IO.println("\n[checkpoint #" + cpId + " saved] '" + label + "' -> message index " + messages.size());
        return cpId;
    }

    void rewind(int cpId) {
        Checkpoint cp = checkpoints.get(cpId);
        int dropped = messages.size() - cp.messageIndex();
        messages.subList(cp.messageIndex(), messages.size()).clear(); // <-- truncate context tail
        checkpoints.subList(cpId + 1, checkpoints.size()).clear();    // <-- drop future checkpoints
        IO.println("\n[rewind -> checkpoint #" + cpId + " '" + cp.label() + "'] dropped "
                + dropped + " messages; context now " + messages.size() + " messages");
    }

    String ask(String userInput) {
        messages.add(Helpers.userMessage(userInput));

        for (int step = 0; step < 10; step++) {
            var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                    .model(MODEL)
                    .messages(messages)
                    .parallelToolCalls(false)
                    .reasoningEffort(ReasoningEffort.NONE)
                    .build();

            var response = client.chat().completions().create(params);
            Helpers.logCall(messages, response);

            var message = response.choicesOrThrow().getFirst().messageOrThrow();
            messages.add(Helpers.assistantMessage(message));

            var toolCalls = message.toolCalls().orElse(List.of());
            if (toolCalls.isEmpty()) {
                return message.content().orElse("");
            }

            for (var call : toolCalls) {
                String result = Orders.execute(call);
                messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
            }
        }

        throw new IllegalStateException("Agent exceeded max iterations");
    }
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    var agent = new OrderAgent(client, "You are a concise order support assistant. Customer ID is CUST-42.");
    agent.saveCheckpoint("initial");

    // 1. Diagnose the delayed order, then bookmark that clean state
    String q1 = "Which of my orders is delayed, and what is the exact reason?";
    IO.println("\n>>> USER: " + q1);
    IO.println("\n<<< AGENT: " + agent.ask(q1));
    int cpAfterDelay = agent.saveCheckpoint("after_delay_check");

    // 2. Go down a noisy tangent inspecting two delivered orders
    String q2 = "Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.";
    IO.println("\n>>> USER (noisy tangent): " + q2);
    IO.println("\n<<< AGENT: " + agent.ask(q2));
    agent.saveCheckpoint("after_delivered_tangent");
    IO.println("Active checkpoints before rewind: " + agent.checkpoints());

    // 3. Rewind back to `cpAfterDelay` -> prove the tangent vanished from memory
    agent.rewind(cpAfterDelay);
    IO.println("Active checkpoints after rewind:  " + agent.checkpoints());

    String q3 = "Which orders have we already inspected in detail in this conversation?";
    IO.println("\n>>> USER (branch B from checkpoint #" + cpAfterDelay + "): " + q3);
    IO.println("\n<<< AGENT: " + agent.ask(q3));

    // 4. Rewind to the same checkpoint again and take the real follow-up branch
    agent.rewind(cpAfterDelay);
    String q4 = "And when is my USB-C Dock arriving?";
    IO.println("\n>>> USER (branch C from checkpoint #" + cpAfterDelay + "): " + q4);
    IO.println("\n<<< AGENT: " + agent.ask(q4));

    Helpers.printContext(agent.messages(), "Final context after branched turn");
    Helpers.printSummary(agent.messages());
}
```

:::

The scenario that the agent executes is quite simple, because a "checkpoint" is nothing more than recording the current length of the `messages` list in our internal state, and "rewinding" just chops off every message added after that index. In the run itself, the agent diagnoses our delayed order, saves a checkpoint, and then wanders down a noisy detour inspecting two already-delivered orders (`ORD-101` and `ORD-104`). From there, we rewind back to that saved checkpoint twice - first asking which orders were inspected (to prove the detour vanished from its memory), and then rewinding again to ask our real follow-up about the USB-C Dock on a clean slate. Below we can see how the agent's context evolves through these branched interactions.

:::code-group {max-height=600px}

```text Python agent run log
[checkpoint #0 saved] 'initial' -> message index 1

>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=266 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=423 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1191 (cached=1188), completion_tokens=87 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...

<<< AGENT: Your delayed order is:

- **ORD-102 — 27-inch Monitor**
- **Exact reason:** Customs placed it on hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**.
- **Location:** Leipzig-Customs-Gateway bonded warehouse
- **Carrier:** FedEx Freight
- **Last update:** December 20, 2026 at 08:30 UTC

[checkpoint #1 saved] 'after_delay_check' -> message index 7

>>> USER (noisy tangent): Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.

=== LLM Call #4 | sending 8 messages | prompt_tokens=1305 (cached=1188), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1955 (cached=1302), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(sF8LTR) -> {"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered", "carrier": {...

=== LLM Call #6 | sending 12 messages | prompt_tokens=2610 (cached=1952), completion_tokens=93 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(sF8LTR) -> {"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered", "carrier": {...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(4SuX2H) -> {"order_id": "ORD-104", "item": "Ergonomic Mouse", "status": "delivered", "carrier": {"nam...

<<< AGENT: - **ORD-101 — Mechanical Keyboard:** Delivered by **DHL Express** to the **destination** on **December 19 at 14:05 UTC**. It was **signed for at the front desk**.

- **ORD-104 — Ergonomic Mouse:** Delivered by **InPost** to a **parcel locker** on **December 18 at 11:20 UTC**. It was **collected by the recipient**.

[checkpoint #2 saved] 'after_delivered_tangent' -> message index 13
Active checkpoints before rewind: [('initial', 1), ('after_delay_check', 7), ('after_delivered_tangent', 13)]

[rewind -> checkpoint #1 'after_delay_check'] dropped 6 messages; context now 7 messages
Active checkpoints after rewind:  [('initial', 1), ('after_delay_check', 7)]

>>> USER (branch B from checkpoint #1): Which orders have we already inspected in detail in this conversation?

=== LLM Call #7 | sending 8 messages | prompt_tokens=1297 (cached=1188), completion_tokens=28 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'Which orders have we already inspected in detail in this conversation?'

<<< AGENT: We inspected **ORD-102 — 27-inch Monitor** in detail, including its full shipping history and customs hold reason.

[rewind -> checkpoint #1 'after_delay_check'] dropped 2 messages; context now 7 messages

>>> USER (branch C from checkpoint #1): And when is my USB-C Dock arriving?

=== LLM Call #8 | sending 8 messages | prompt_tokens=1294 (cached=1188), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #9 | sending 10 messages | prompt_tokens=1970 (cached=1291), completion_tokens=41 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(txToL3) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...

<<< AGENT: Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s currently in transit to the local delivery depot via UPS.

=== Final context after branched turn (11 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(BveL2w) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(3dl6Mb) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **ORD-102 — 27-inch Monitor**\n- **Exact reason:** Customs placed...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(txToL3) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...
  [10] assistant: 'Your **USB-C Dock (ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s curren...'

--- Summary: final list has 11 messages, and across 9 calls we shipped 12311 prompt tokens total. ---
```

```text Java agent run log
[checkpoint #0 saved] 'initial' -> message index 1

>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=219 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=347 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1013 (cached=0), completion_tokens=80 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...

<<< AGENT: Your delayed order is:

- **Order:** ORD-102 — 27-inch Monitor  
- **Exact reason:** **Customs hold because the commercial invoice is missing the buyer’s tax ID (EORI/NIP).**  
- **Location:** Leipzig-Customs-Gateway bonded warehouse  
- **Carrier:** FedEx Freight (AWB **FDX-99201445**)

[checkpoint #1 saved] 'after_delay_check' -> message index 7

>>> USER (noisy tangent): Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.

=== LLM Call #4 | sending 8 messages | prompt_tokens=1120 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1676 (cached=1117), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(tU5hJR) -> {"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered","carrier":{"name":"...

=== LLM Call #6 | sending 12 messages | prompt_tokens=2237 (cached=1673), completion_tokens=99 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(tU5hJR) -> {"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered","carrier":{"name":"...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(ckYGbn) -> {"orderId":"ORD-104","item":"Ergonomic Mouse","status":"delivered","carrier":{"name":"InPo...

<<< AGENT: - **ORD-101 — Mechanical Keyboard:** Delivered by **DHL Express** to the destination on **December 19, 2026 at 14:05 UTC**. It was **signed for at the front desk**.
- **ORD-104 — Ergonomic Mouse:** Delivered by **InPost** to a **parcel locker** on **December 18, 2026 at 11:20 UTC**. It was **collected by the recipient**.

[checkpoint #2 saved] 'after_delivered_tangent' -> message index 13
Active checkpoints before rewind: [Checkpoint[label=initial, messageIndex=1], Checkpoint[label=after_delay_check, messageIndex=7], Checkpoint[label=after_delivered_tangent, messageIndex=13]]

[rewind -> checkpoint #1 'after_delay_check'] dropped 6 messages; context now 7 messages
Active checkpoints after rewind:  [Checkpoint[label=initial, messageIndex=1], Checkpoint[label=after_delay_check, messageIndex=7]]

>>> USER (branch B from checkpoint #1): Which orders have we already inspected in detail in this conversation?

=== LLM Call #7 | sending 8 messages | prompt_tokens=1112 (cached=0), completion_tokens=29 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'Which orders have we already inspected in detail in this conversation?'

<<< AGENT: We inspected **Order ORD-102 — 27-inch Monitor** in detail, including its full shipping history and customs hold reason.

[rewind -> checkpoint #1 'after_delay_check'] dropped 2 messages; context now 7 messages

>>> USER (branch C from checkpoint #1): And when is my USB-C Dock arriving?

=== LLM Call #8 | sending 8 messages | prompt_tokens=1109 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'And when is my USB-C Dock arriving?'

=== LLM Call #9 | sending 10 messages | prompt_tokens=1691 (cached=1106), completion_tokens=42 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(W6kTM1) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...

<<< AGENT: Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s currently in transit to the local delivery depot via UPS.

=== Final context after branched turn (11 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42.'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(mPPAI8) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(2GKisF) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** **...'
  [7] user: 'And when is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(W6kTM1) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...
  [10] assistant: 'Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s ...'

--- Summary: final list has 11 messages, and across 9 calls we shipped 10524 prompt tokens total. ---
```

:::

The logs pretty much speak for themselves, and they drive home a liberating truth: because the LLM is completely stateless, "time travel" requires zero cooperation from the model - we just slice our `messages` list back to index `7` (while trimming future entries from `checkpoints` so our internal state stays in sync). On `Call #7`, barely a second after reading the full delivery histories of `ORD-101` and `ORD-104`, the agent reports having inspected only `ORD-102`, and our final `11`-message context ends up looking as if neither the detour nor the test question ever happened. In day-to-day work with coding or research agents, rewinding is almost always smarter than arguing with a model that wandered down a dead end: instead of piling "no, undo that" prompts onto an already polluted context, you jump back to the last clean checkpoint and steer differently. Just keep one real-world catch in mind: slicing `messages` gives the model instant amnesia, **not** an undo button for the outside world - if a tool already edited files on disk or mutated a database during that discarded branch, your agent has to roll those side effects back separately.

:::aside Rewinding is prefix-cache friendly
Take a closer look at `cached=1188` in the Python run log on `Call #4` (entering the noisy detour), `Call #7` (Branch B after the first rewind), and `Call #8` (Branch C after the second rewind). Unlike naive sliding-window eviction - which deletes old messages from the *front* of `messages`, shifts every token that follows, and busts the provider's prompt KV-cache on every turn - rewinding only chops off the *tail*. Because messages `[0..6]` at `checkpoint #1` never changed by a single token, every branch spawned from that checkpoint can reuse the exact same cached prefix on the provider's GPUs.

Now look at the same calls in the Java log: `cached=0` on `Call #4`, `Call #7`, and `Call #8`. Same code, same model, same rewind - no cache. Prompt caching is best-effort, not a contract: only prompts of at least `1,024` tokens are eligible (Java's `Call #3` weighed `1,013`, so nothing got cached before entering the detour), requests are routed to machines by a hash of the prompt prefix, and cached entries are evicted after a few minutes of inactivity. Even with a stable prefix, a hit is never guaranteed - a cache-friendly layout is a precondition, not a promise.

_* This aside explanation was generated for you by Gemini 4 Carbon._
:::

### The blessing of compaction

:::aside The curse of perfect memory
Once I understood how compaction works in AI agents, the first thing that instinctively came to mind was Borges's short story "Funes the Memorious", which tells the tale of a young boy who gains an absolute memory after falling from a horse.

Funes remembers every leaf on every tree he has ever seen, as well as every specific moment in which he saw each of those leaves. It takes him an entire day just to mentally reconstruct a single day from his past.

This extraordinary gift, however, proves to be a curse. Funes loses almost all capacity for generalization. He cannot grasp why a dog seen in profile at 3:14 PM should bear the same name as a dog seen from the front at 3:15 PM - after all, they are two entirely different images.

As Borges writes:
> To think is to forget differences, to generalize, to create abstractions.

Similar aberrations occur with oversized LLM contexts. When a context window is stuffed with excessive detail, an LLM - instead of focusing on the task at hand - gets distracted by everything occupying its "mind". Summarizing and generalizing what has already transpired provides, quite literally, a reprieve and creates space to focus on the here and now.
:::

The compaction mechanism is perhaps one I personally overuse in my daily work (though maybe I should manage my sessions more carefully). Especially on larger tasks, once I reach a milestone and start a new phase, I treat compaction as a "handoff" into the next stage of work. I wouldn't claim it always works perfectly, but it's fast and spares me a manual context switch.

And how does it work under the hood? It couldn't be simpler: it's just a separate request to the LLM asking it to summarize the conversation history so far. The resulting summary then replaces the bloated history, keeping the essential facts while freeing up space for the rest of the conversation:

:::code-group

```python Python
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
```

```java Java
class OrderAgent {
    private static final String MODEL = "gpt-5.6-luna";
    private static final String COMPACT_PROMPT = """
            Do not call any tools. Summarize the conversation so far into concise bullet points \
            so another assistant turn can continue seamlessly. Preserve all concrete facts discovered: \
            order IDs, items, statuses, carriers/AWBs, delivery dates/locations, and exact hold reasons. \
            Drop raw warehouse scan chatter.""";

    private final OpenAIClient client;
    private final List<ChatCompletionMessageParam> messages = new ArrayList<>();

    OrderAgent(OpenAIClient client, String systemPrompt) {
        this.client = client;
        this.messages.add(Helpers.systemMessage(systemPrompt));
    }

    List<ChatCompletionMessageParam> messages() {
        return messages;
    }

    void compact() {
        int beforeCount = messages.size();
        var compactRequest = new ArrayList<>(messages);
        compactRequest.add(Helpers.userMessage(COMPACT_PROMPT));

        // Keep `tools` + `parallelToolCalls` identical to `ask()` so prefix KV-cache stays hot!
        var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                .model(MODEL)
                .messages(compactRequest)
                .parallelToolCalls(false)
                .reasoningEffort(ReasoningEffort.NONE)
                .build();

        var response = client.chat().completions().create(params);
        Helpers.logCall(compactRequest, response);

        String summary = response.choicesOrThrow().getFirst().messageOrThrow().content().orElse("");

        // Keep system prompt at [0]; replace history [1..) with a single summary message
        messages.subList(1, messages.size()).clear();
        messages.add(Helpers.assistantMessage("[Compacted context summary]\n" + summary));

        IO.println("\n[compact] " + beforeCount + " messages -> " + messages.size() + " messages:\n" + summary);
    }

    String ask(String userInput) {
        messages.add(Helpers.userMessage(userInput));

        for (int step = 0; step < 10; step++) {
            var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                    .model(MODEL)
                    .messages(messages)
                    .parallelToolCalls(false)
                    .reasoningEffort(ReasoningEffort.NONE)
                    .build();

            var response = client.chat().completions().create(params);
            Helpers.logCall(messages, response);

            var message = response.choicesOrThrow().getFirst().messageOrThrow();
            messages.add(Helpers.assistantMessage(message));

            var toolCalls = message.toolCalls().orElse(List.of());
            if (toolCalls.isEmpty()) {
                return message.content().orElse("");
            }

            for (var call : toolCalls) {
                String result = Orders.execute(call);
                messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
            }
        }

        throw new IllegalStateException("Agent exceeded max iterations");
    }
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    var agent = new OrderAgent(
            client,
            "You are a concise order support assistant. Customer ID is CUST-42. "
                    + "Always look up order details with tools directly without asking confirmation.");

    for (String q : List.of(
            "Which of my orders is delayed, and what is the exact reason?",
            "When is my USB-C Dock arriving?",
            "Where was my Mechanical Keyboard left when it was delivered?")) {
        IO.println("\n>>> USER: " + q);
        IO.println("\n<<< AGENT: " + agent.ask(q));
    }

    IO.println("\n>>> MANUAL /compact TRIGGERED <<<");
    agent.compact();

    String followup = "Write a 3-bullet update for my manager covering: "
            + "(1) the delayed monitor's order ID, AWB, and blocker, "
            + "(2) when the USB-C dock arrives, and "
            + "(3) where the keyboard was delivered.";
    IO.println("\n>>> USER (post-compaction): " + followup);
    IO.println("\n<<< AGENT: " + agent.ask(followup));

    Helpers.printContext(agent.messages(), "Final context after compaction + follow-up");
    Helpers.printSummary(agent.messages());
}
```

:::

In this scenario, we first ask three separate questions (`ORD-102`'s delay, `ORD-103`'s arrival date, and `ORD-101`'s delivery drop-off), deliberately letting all the bulky carrier and warehouse JSON logs pile up in `messages`. We then trigger `compact()`, which asks the LLM to distill the conversation so far and replaces the entire accumulated history (`messages[1:]`) with a single summary message - preserving concrete facts like order IDs, AWBs, dates, and hold reasons while discarding the raw scan chatter. Finally, we ask for a three-bullet manager update spanning all three orders, showing that the agent can answer seamlessly from that tiny compacted context without calling a single tool again.

:::code-group {max-height=600px}

```text Python agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=278 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=435 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1203 (cached=0), completion_tokens=77 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...

<<< AGENT: Your delayed order is:

- **Order:** ORD-102 — 27-inch Monitor  
- **Exact reason:** Customs hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**.  
- **Location:** Leipzig Customs Gateway bonded warehouse  
- **Carrier:** FedEx Freight, tracking/AWB **FDX-99201445**

>>> USER: When is my USB-C Dock arriving?

=== LLM Call #4 | sending 8 messages | prompt_tokens=1295 (cached=1200), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** Custo...'
  [7] user: 'When is my USB-C Dock arriving?'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1971 (cached=1292), completion_tokens=58 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** Custo...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(ucV1BE) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...

<<< AGENT: Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**.

It’s currently in transit to the local delivery depot via **UPS**. Tracking number: **1Z999AA10123456784**.

>>> USER: Where was my Mechanical Keyboard left when it was delivered?

=== LLM Call #6 | sending 12 messages | prompt_tokens=2047 (cached=1968), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** Custo...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(ucV1BE) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...
  [10] assistant: 'Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**.\n\nIt’s...'
  [11] user: 'Where was my Mechanical Keyboard left when it was delivered?'

=== LLM Call #7 | sending 14 messages | prompt_tokens=2697 (cached=2044), completion_tokens=25 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** Custo...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(ucV1BE) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...
  [10] assistant: 'Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**.\n\nIt’s...'
  [11] user: 'Where was my Mechanical Keyboard left when it was delivered?'
  [12] assistant -> tool_calls([GetOrderHistory])
  [13] tool(yJZZA6) -> {"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered", "carrier": {...

<<< AGENT: Your **Mechanical Keyboard (Order ORD-101)** was delivered and **signed for at the front desk**.

>>> MANUAL /compact TRIGGERED <<<

=== LLM Call #8 | sending 16 messages | prompt_tokens=2788 (cached=2694), completion_tokens=208 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(knHusN) -> [{"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered"}, {"order_id...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(9YfaTv) -> {"order_id": "ORD-102", "item": "27-inch Monitor", "status": "delayed", "carrier": {"name"...
  [6] assistant: 'Your delayed order is:\n\n- **Order:** ORD-102 — 27-inch Monitor  \n- **Exact reason:** Custo...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([GetOrderHistory])
  [9] tool(ucV1BE) -> {"order_id": "ORD-103", "item": "USB-C Dock", "status": "shipped", "carrier": {"name": "UP...
  [10] assistant: 'Your **USB-C Dock (Order ORD-103)** is scheduled to arrive on **December 23, 2026**.\n\nIt’s...'
  [11] user: 'Where was my Mechanical Keyboard left when it was delivered?'
  [12] assistant -> tool_calls([GetOrderHistory])
  [13] tool(yJZZA6) -> {"order_id": "ORD-101", "item": "Mechanical Keyboard", "status": "delivered", "carrier": {...
  [14] assistant: 'Your **Mechanical Keyboard (Order ORD-101)** was delivered and **signed for at the front d...'
  [15] user: 'Do not call any tools. Summarize the conversation so far into concise bullet points so ano...'

[compact] 15 messages -> 2 messages:
- Customer ID: **CUST-42**
- **ORD-101 — Mechanical Keyboard:** Delivered by **DHL Express** (AWB **DHL-88492011**); left/signed at the **front desk**.
- **ORD-102 — 27-inch Monitor:** **Delayed** with **FedEx Freight** (AWB **FDX-99201445**); held at the **Leipzig Customs Gateway** because the commercial invoice is missing the buyer’s **EORI/NIP tax ID**.
- **ORD-103 — USB-C Dock:** **Shipped** via **UPS** (AWB **1Z999AA10123456784**); scheduled for delivery on **December 23, 2026**; currently in transit to the local delivery depot.
- **ORD-104 — Ergonomic Mouse:** Delivered; carrier and delivery-location details were not retrieved.
- **ORD-105 — Webcam 4K:** Processing; carrier and delivery details were not retrieved.

>>> USER (post-compaction): Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, and blocker, (2) when the USB-C dock arrives, and (3) where the keyboard was delivered.

=== LLM Call #9 | sending 3 messages | prompt_tokens=529 (cached=0), completion_tokens=100 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] assistant: '[Compacted context summary]\n- Customer ID: **CUST-42**\n- **ORD-101 — Mechanical Keyboard:*...'
  [2] user: "Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, ..."

<<< AGENT: - **27-inch Monitor:** Order **ORD-102**, AWB **FDX-99201445**; delayed at the Leipzig Customs Gateway because the commercial invoice is missing the buyer’s **EORI/NIP tax ID**.
- **USB-C Dock:** Order **ORD-103** is scheduled to arrive **December 23, 2026**.
- **Mechanical Keyboard:** Order **ORD-101** was delivered to and signed for at the **front desk**.

=== Final context after compaction + follow-up (4 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] assistant: '[Compacted context summary]\n- Customer ID: **CUST-42**\n- **ORD-101 — Mechanical Keyboard:*...'
  [2] user: "Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, ..."
  [3] assistant: '- **27-inch Monitor:** Order **ORD-102**, AWB **FDX-99201445**; delayed at the Leipzig Cus...'

--- Summary: final list has 4 messages, and across 9 calls we shipped 13243 prompt tokens total. ---
```

```text Java agent run log
>>> USER: Which of my orders is delayed, and what is the exact reason?

=== LLM Call #1 | sending 2 messages | prompt_tokens=231 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'

=== LLM Call #2 | sending 4 messages | prompt_tokens=359 (cached=0), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #3 | sending 6 messages | prompt_tokens=1025 (cached=0), completion_tokens=67 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...

<<< AGENT: Your delayed order is **ORD-102 — 27-inch Monitor**.

**Exact reason:** FedEx Freight placed it on a customs hold because the **commercial invoice is missing the buyer’s tax ID (EORI/NIP)**. It is currently in a bonded warehouse at the **Leipzig Customs Gateway**.

>>> USER: When is my USB-C Dock arriving?

=== LLM Call #4 | sending 8 messages | prompt_tokens=1107 (cached=0), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'

=== LLM Call #5 | sending 10 messages | prompt_tokens=1235 (cached=1104), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #6 | sending 12 messages | prompt_tokens=1817 (cached=1232), completion_tokens=42 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(UpWbgg) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...

<<< AGENT: Your **USB-C Dock (order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s currently in transit to the local delivery depot via UPS.

>>> USER: Where was my Mechanical Keyboard left when it was delivered?

=== LLM Call #7 | sending 14 messages | prompt_tokens=1877 (cached=1814), completion_tokens=22 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(UpWbgg) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...
  [12] assistant: 'Your **USB-C Dock (order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s ...'
  [13] user: 'Where was my Mechanical Keyboard left when it was delivered?'

=== LLM Call #8 | sending 16 messages | prompt_tokens=2005 (cached=1874), completion_tokens=21 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(UpWbgg) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...
  [12] assistant: 'Your **USB-C Dock (order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s ...'
  [13] user: 'Where was my Mechanical Keyboard left when it was delivered?'
  [14] assistant -> tool_calls([ListCustomerOrders])
  [15] tool(ozA4Ys) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...

=== LLM Call #9 | sending 18 messages | prompt_tokens=2561 (cached=2002), completion_tokens=35 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(UpWbgg) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...
  [12] assistant: 'Your **USB-C Dock (order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s ...'
  [13] user: 'Where was my Mechanical Keyboard left when it was delivered?'
  [14] assistant -> tool_calls([ListCustomerOrders])
  [15] tool(ozA4Ys) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [16] assistant -> tool_calls([GetOrderHistory])
  [17] tool(n1NW4q) -> {"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered","carrier":{"name":"...

<<< AGENT: Your **Mechanical Keyboard (order ORD-101)** was left at the **front desk** and signed for on **December 19, 2026**.

>>> MANUAL /compact TRIGGERED <<<

=== LLM Call #10 | sending 20 messages | prompt_tokens=2662 (cached=2558), completion_tokens=256 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] user: 'Which of my orders is delayed, and what is the exact reason?'
  [2] assistant -> tool_calls([ListCustomerOrders])
  [3] tool(l07gyg) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [4] assistant -> tool_calls([GetOrderHistory])
  [5] tool(lDTzaz) -> {"orderId":"ORD-102","item":"27-inch Monitor","status":"delayed","carrier":{"name":"FedEx ...
  [6] assistant: 'Your delayed order is **ORD-102 — 27-inch Monitor**.\n\n**Exact reason:** FedEx Freight pl...'
  [7] user: 'When is my USB-C Dock arriving?'
  [8] assistant -> tool_calls([ListCustomerOrders])
  [9] tool(mXVuVk) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [10] assistant -> tool_calls([GetOrderHistory])
  [11] tool(UpWbgg) -> {"orderId":"ORD-103","item":"USB-C Dock","status":"shipped","carrier":{"name":"UPS","awb":...
  [12] assistant: 'Your **USB-C Dock (order ORD-103)** is scheduled to arrive on **December 23, 2026**. It’s ...'
  [13] user: 'Where was my Mechanical Keyboard left when it was delivered?'
  [14] assistant -> tool_calls([ListCustomerOrders])
  [15] tool(ozA4Ys) -> [{"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered"},{"orderId":"ORD-1...
  [16] assistant -> tool_calls([GetOrderHistory])
  [17] tool(n1NW4q) -> {"orderId":"ORD-101","item":"Mechanical Keyboard","status":"delivered","carrier":{"name":"...
  [18] assistant: 'Your **Mechanical Keyboard (order ORD-101)** was left at the **front desk** and signed for...'
  [19] user: 'Do not call any tools. Summarize the conversation so far into concise bullet points so ano...'

[compact] 19 messages -> 2 messages:
- Customer ID: **CUST-42**
- **ORD-101 — Mechanical Keyboard**
  - Status: **Delivered**
  - Carrier: **DHL Express**
  - AWB: **DHL-88492011**
  - Delivered **December 19, 2026**
  - Left at and signed for at the **front desk**
- **ORD-102 — 27-inch Monitor**
  - Status: **Delayed**
  - Carrier: **FedEx Freight**
  - AWB: **FDX-99201445**
  - Exact reason: **Customs hold because the commercial invoice is missing the buyer’s tax ID (EORI/NIP)**; held in a bonded warehouse at the **Leipzig Customs Gateway**
- **ORD-103 — USB-C Dock**
  - Status: **Shipped**
  - Carrier: **UPS**
  - AWB: **1Z999AA10123456784**
  - Scheduled delivery: **December 23, 2026**
  - In transit to the local delivery depot
- **ORD-104 — Ergonomic Mouse**
  - Status: **Delivered**
- **ORD-105 — Webcam 4K**
  - Status: **Processing**

>>> USER (post-compaction): Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, and blocker, (2) when the USB-C dock arrives, and (3) where the keyboard was delivered.

=== LLM Call #11 | sending 3 messages | prompt_tokens=530 (cached=0), completion_tokens=106 ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] assistant: '[Compacted context summary]\n- Customer ID: **CUST-42**\n- **ORD-101 — Mechanical Keyboard...'
  [2] user: 'Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, ...'

<<< AGENT: - **27-inch Monitor:** Order **ORD-102**, AWB **FDX-99201445**; blocked at customs because the commercial invoice is missing the buyer’s tax ID (EORI/NIP).
- **USB-C Dock:** Order **ORD-103** is scheduled to arrive **December 23, 2026**.
- **Mechanical Keyboard:** Order **ORD-101** was delivered to and signed for at the **front desk** on **December 19, 2026**.

=== Final context after compaction + follow-up (4 messages) ===
  [0] system: 'You are a concise order support assistant. Customer ID is CUST-42. Always look up order de...'
  [1] assistant: '[Compacted context summary]\n- Customer ID: **CUST-42**\n- **ORD-101 — Mechanical Keyboard...'
  [2] user: 'Write a 3-bullet update for my manager covering: (1) the delayed monitor's order ID, AWB, ...'
  [3] assistant: '- **27-inch Monitor:** Order **ORD-102**, AWB **FDX-99201445**; blocked at customs because...'

--- Summary: final list has 4 messages, and across 11 calls we shipped 15409 prompt tokens total. ---
```

:::

A handful of dry facts:

- **~80% prompt compression in one stroke.** Right before `/compact`, our request had grown to `2,788` tokens in Python and `2,662` in Java (`15` and `19` accumulated messages); on the very next turn (`Call #9` / `Call #11`), we shipped just `529` / `530` prompt tokens and ended the whole session with `4` messages.
- **Zero tool re-fetches (unlike our ephemeral scratchpad earlier).** Because compaction distills key facts (`ORD-102`, `FDX-99201445`, `EORI/NIP`, `ORD-103`'s date, `ORD-101`'s front-desk delivery) instead of blindly wiping tool history, the post-compaction manager summary is answered in a single LLM call with zero tool invocations. You don't have to be a genius to notice that the quality of the compaction prompt matters, and that a "one size fits all" approach unfortunately won't always work.
- **One extra LLM call, a cache reset, and lossy memory.** Compaction isn't free: it costs one summarization call up front, resets the prefix cache to `cached=0` on the first turn after replacing `messages[1:]`, and permanently drops any detail `COMPACT_PROMPT` didn't think was worth keeping.

:::aside Why does `compact()` still pass `tools=TOOLS` when we forbid tool calls?
Look closely at `compact()` in both snippets: even though `COMPACT_PROMPT` starts with `"Do not call any tools"`, we still pass `tools=TOOLS` and `parallel_tool_calls=False` - identical to `ask()` - instead of omitting `tools` or setting `tool_choice="none"`. Why?

When I first built this example and omitted `tools=TOOLS` (figuring a plain-text summary didn't need tool schemas), the compaction call returned `cached=0`. Passing `tools=TOOLS` with `tool_choice="none"` *also* returned `cached=0`! We can't see how `gpt-5.6-luna` renders its prompt, but the Harmony format from [the previous post](i-know-your-name-agent-loop.md) gives a strong hint: there, tool definitions live in the `developer` header *above* `messages[1..N]`, and it's a fair bet that `tool_choice` routing ends up somewhere up there too. OpenAI's prompt caching docs confirm at least the first part - the list of tools is part of the cached prefix. So changing either parameter most likely mutates the very top of the prompt and invalidates the entire KV-cache behind it - which on a 100k-token session makes `/compact` several times more expensive than a normal turn! Keeping the request parameters identical and simply appending `"Do not call any tools"` in `COMPACT_PROMPT` at the tail preserves the whole prefix, giving us `cached=2694` (`96.6%`) in Python and `cached=2558` (`96.1%`) in Java.
:::

## Was the exorcism successful?

Take one step back and look at what actually happened across our four examples. The underlying model (`gpt-5.6-luna`) never changed a single weight - it didn't suddenly grow a selective memory, learn how to undo a bad turn, or decide on its own to tidy up its workspace. Every bit of that "agency" came from a few dozen lines of ordinary Python and Java slicing, rewinding, and rewriting a `messages` list around completely stateless inference. And real-world agents (GitHub Copilot, Claude Code, OpenCode, Cursor) don't pick just one of these tricks - they stack all of them together: **subagents** act like ephemeral scratchpads (burning dozens of noisy file searches in a throwaway child loop and returning only a clean summary), **`/rewind` and undo** jump back to saved checkpoints whenever an approach goes sideways, and **auto-compaction** steps in as a phase handoff before the context window rots.

Put the **agent loop** from the [previous post](i-know-your-name-agent-loop.md) together with **agent context** from this one, and you now know the true names of the two biggest demons behind every AI agent on the market. Almost everything else in the current hype cycle - skills, subagents, RAG, MCP, memory layers - really comes down to clever strategies for deciding *what* enters or leaves this exact context, and *when* (I will call those demons by their names in future posts too).

If you've made it all the way to the end, hats off to you - it means scrolling through TikTok reels hasn't completely fried your attention span yet, and you are still capable of sustained focus. I encourage you to grab the [code examples from GitHub](https://github.com/dsinczak/damiansinczak.dev/tree/main/examples/and-his-name-is-agent-context) and run a few quick experiments of your own (even using your favorite coding agent to help): tweak `COMPACT_PROMPT`, stuff more noise into the order history, or combine checkpoints with an ephemeral scratchpad and watch what happens to the token counts. Sometimes, the outcomes can be quite surprising.

:::aside An interesting fact, straight from Gemini
> "Between late 2024 and mid-2025, Andrej Karpathy and Tobias Lütke (Shopify's CEO) publicly killed the buzzword 'prompt engineering' and replaced it with 'context engineering' for the exact reason your post proves: writing a clever static paragraph in `messages[0]` is maybe 5% of building an agent, while the other 95% is dynamic systems engineering - deciding what enters `messages` just-in-time (skills, RAG, tool outputs), what gets masked or evicted (scratchpad, rewind), and how state gets compressed (compaction) without busting the KV cache or blowing the 40% attention-rot budget!"

_* That note came straight from the `"Did you know?"` section my agent appends to every reply while we work together - one of my small ways of fighting AI-induced brain atrophy, which I described in my very first post: [AI-Induced skill atrophy](ai-skill-atrophy.md). And yes, as I admitted back then, it clutters my own agent's context a bit - now you know why I care so much about compacting it._
:::
