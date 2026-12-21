from datetime import date, timedelta
import json

import openai
from pydantic import BaseModel, Field

# --- Fake order system (dates relative to today so provider's injected Current date never fights them) ---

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


# --- Tools as Pydantic Command objects (native openai.pydantic_function_tool) ---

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
