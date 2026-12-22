---
title: And his name is... agent context
description: "Your agent knows nothing, then everything, and then too much. Let's explore context, compaction, and the art of forgetting."
publishedAt: 2026-12-16
draft: false
---

This is another post in my series on "calling demons by their names" (you can find the beginning of the series here: [The Agent Loop - I Know Your Name](i-know-your-name-agent-loop.md)). This time, we will grapple with the most powerful of them all: agent context (at least in my opinion), so quite early on in the series we'll deal with the final boss. However, without understanding what "context" truly is, the control we have over it, and the possibilities it opens up, none of the subsequent concepts related to agents will make sense. I invite you to read on - I hope that, by the end, your understanding of the fundamentals of agents will be complete.

![I Am Complete](./and-his-name-is-agent-context/i-am-complete.gif)

To put it somewhat crudely, an agent, in its simplest form, manages an ever-growing collection of messages (alongside its tool definitions) - including the system prompt, user input, LLM responses, and tool calls with their results - shuttled back and forth to the LLM provider within the agent's operational loop. On the other end, the provider flattens the whole request - using its own proprietary format (e.g. Harmony) - into a single sequence of tokens, which then undergoes inference. The agent receives the result and takes action based on both the content of that response and its own internal programming. And before the experts pounce on me - yes, this entire simplification is full of omissions and oversimplifications, but it serves to build a mental model that is easy to grasp and can later be expanded upon with further layers of abstraction.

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
        Format["<b>Proprietary format</b><br/>flatten into token sequence<br/>(e.g. Harmony)"]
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

This is a simple order "system" that allows us to retrieve a list of orders as well as the history of a specific order (both actions are defined as tools that our agent can use). The volume of data is intentionally substantial, ensuring that the JSON we work with contributes meaningfully to the size of the context sent to the LLM.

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

Of course, before our "demon" becomes overstuffed, it will also start to lose its wits. Without going into too much detail (as that’s a topic for another post), the more tokens we feed into it, the higher the probability that its responses will become less accurate. The collective wisdom of LLM users online has empirically determined that a 40% utilization of the context window is the "sweet spot." Beyond this point, people notice a progressive degradation in the quality of the responses (I recommend searching Google for phrases like `"context window" "40%" budget OR cap OR threshold LLM agent` if you’d like to learn more).

:::aside Why did Python eat ~740 more tokens than Java?
If you compare the two summary lines, you might notice something odd: same model, same two questions, same 5 calls, same 11 messages - yet Python shipped **5,094** prompt tokens while Java shipped **4,357** (about **17% more**). Two invisible serialization details are to blame:

- **Tool schema metadata (`Call #1`: `266` vs `219` tokens).** Before a single tool even runs, Pydantic's JSON Schema generator emits extra metadata (like `"title"` fields on models and properties) that the Java SDK's Jackson generator leaves out. That is `+47` tokens on Call #1, paid on all 5 calls (`235` tokens total) just for having the tools registered.
- **Whitespace in `json.dumps()` (`~500` tokens across Calls #2-#5).** Look at message `[3]` in both logs: Python's `json.dumps()` defaults to `separators=(", ", ": ")` (putting spaces after every comma and colon), whereas Jackson's `writeValueAsString()` emits compact JSON with zero whitespace.

In a normal REST service, nobody cares about a few dozen extra spaces in a JSON payload. Inside an accumulating agent loop, **every stray space in a tool result stays in `messages` and gets rebilled on every turn that follows**. Passing `separators=(",", ":")` to `json.dumps()` is a free ~10-15% discount on JSON-heavy Python tools.

_* this aside explanation was generated for you by Gemini 4 Carbon._
:::

## Let the exorcism begin

Hopefully, your imagination is already telling you that "with this kind of power, you can do anything" (for better or for worse). In the examples below, I’ll show you how you can play with context when working with an AI agent. I’m not exactly reinventing the wheel here; rather, I’ll highlight a few existing mechanisms that you’ve likely already encountered if you work with AI agents.

This, however, is my goal: I want you to walk away with a sense of agency and simplicity. An agent is not a magician, nor is it some advanced, sci-fi-style technology; in reality, it is just fairly simple code combined with a number of clever tricks for working with LLMs. I don’t mean to diminish the work of those who build these agents—I suspect that discovering some of these optimization methods required a great deal of experimentation and genuine creativity on their part. Nevertheless, the hype surrounding this technology has grown so immense that breaking these concepts down into their fundamental components gives me peace of mind and helps me sleep better, as I know it’s not beyond my grasp. Furthermore, by understanding the underlying principles of various techniques, we can make better use of the tools built upon them. So, even if you don’t plan on creating agents yourself, knowing how they likely function will certainly help you use them more effectively.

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

Now when we run the agent the results might surprise us: the agent will still be able to answer the questions correctly, but the intermediate tool calls and their outputs will not clutter the context for subsequent turns.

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

