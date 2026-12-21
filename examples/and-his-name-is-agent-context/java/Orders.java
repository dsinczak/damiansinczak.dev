import com.fasterxml.jackson.annotation.JsonClassDescription;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.openai.models.chat.completions.ChatCompletionCreateParams;
import com.openai.models.chat.completions.ChatCompletionMessageToolCall;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Orders {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final LocalDate TODAY = LocalDate.now();

    public record Carrier(String name, String awb, double weightKg, String incoterms) {}

    public record ScanEvent(String ts, String code, String hub, String detail) {}

    public record Order(String orderId, String item, String status, Carrier carrier, List<ScanEvent> events) {}

    public record OrderSummary(String orderId, String item, String status) {}

    private static final Map<String, Order> ORDERS = buildOrders();

    private Orders() {}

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

    // --- Tools modeled as a sealed Command hierarchy ---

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
