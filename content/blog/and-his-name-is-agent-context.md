---
title: And his name is... agent context
description: "Your agent knows nothing then everything and then too much. Let’s explore context, compaction, and the art of forgetting."
publishedAt: 2026-12-16
draft: false
---

This is another post in my series on "calling demons by their names" (you can find the beginning of the series here: [The Agent Loop - I Know Your Name](i-know-your-name-agent-loop.md)). This time, we will grapple with the most powerful of them all: agent context (or at least in my opinion), so, quite early on in the series as a whole, we’ll deal with the final boss. However, without understanding what "context" truly is, the control we have over it, and the possibilities it opens up, none of the subsequent concepts related to agents will make sense. I invite you to read on - I hope that, by the end, your understanding of the fundamentals of agents will be complete.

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
If you are interested in what happens on the provider’s side—how tokenization, embeddings, and the rest of that "black magic" (which I prefer to keep inside a "black box" and treat as such) actually work—I recommend checking out a series of articles by my colleague Paweł Włodarski. He dives deep into the complexities—confronting and demystifying the "demons" at a much lower level of hell—and you can start here:

- [Part 1: Tokenization](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-1-tokenization-from-token-wlodarski-j1vbf/)
- [Part 2: Token Embeddings](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-2-token-embeddings-rise-pawel-wlodarski-nxxpf/)

This read certainly dispels some illusions—suggesting that what awaits us on the other side isn’t a sentient Skynet (or, if it is, we have until 2029 to defend ourselves, according to the *Terminator 2* timeline), but rather an incredibly complex, industrial-scale deep neural network (just to be safe, though, don’t go mentioning where John Connor is).
:::

## An innocent victim

Before we dive into the agent's code, we need a domain problem to work with. Since I’m not particularly creative in this regard, I’ll reuse a veteran of training sessions and tutorials: an order management system. I will present all the examples in two flavors—Python (since the whole world knows it by now) and Java (because I have a soft spot for it)—and I will strive to keep the code in a very similar format so that it can be easily compared.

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

You can find full working source [here](https://github.com/dsinczak/damiansinczak.dev/blob/b67216b714a624737d0da1146aa6aff3e52cb420/examples/and-his-name-is-agent-context) in my GitHub repository. Each example is self-contained and easy to run locally.

## The deamon of gluttony, Belzebub