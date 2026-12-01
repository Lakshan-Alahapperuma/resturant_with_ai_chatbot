import os
from typing import Any, Optional
import httpx

BACKEND_API_URL = os.getenv("BACKEND_API_URL", "http://localhost:4000/api/v1")


class BackendToolClient:
    """Controlled backend tool bridge. Every price, stock, cart, and order action executes against NestJS."""

    def __init__(self, auth_header: Optional[str] = None, cart_session_token: Optional[str] = None):
        self.headers: dict[str, str] = {"Content-Type": "application/json"}
        if auth_header:
            self.headers["Authorization"] = auth_header
        if cart_session_token:
            self.headers["x-cart-session"] = cart_session_token

    async def _request(self, method: str, path: str, json_body: Any = None, params: dict[str, Any] | None = None) -> Any:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.request(
                method,
                f"{BACKEND_API_URL}{path}",
                headers=self.headers,
                json=json_body,
                params=params,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_today_menu(self) -> dict[str, Any]:
        return await self._request("GET", "/menu/today")

    async def get_popular_dishes(self, limit: int = 5) -> list[dict[str, Any]]:
        return await self._request("GET", "/menu/popular", params={"limit": limit})

    async def get_meal_pairings(self, menu_item_id: str) -> list[dict[str, Any]]:
        return await self._request("GET", f"/menu/items/{menu_item_id}/pairings")

    async def get_active_promotions(self) -> dict[str, Any]:
        return await self._request("GET", "/menu/promotions")

    async def search_food(
        self, query: str = "", category: Optional[str] = None, dietary: Optional[str] = None, max_price_minor: Optional[int] = None
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {}
        if query:
            params["search"] = query
        if category:
            params["category"] = category
        if dietary:
            params["dietary"] = dietary
        items = await self._request("GET", "/menu/items", params=params)
        if max_price_minor is not None:
            items = [i for i in items if i.get("priceMinor", 0) <= max_price_minor]
        return items

    async def get_food_details(self, menu_item_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/menu/items/{menu_item_id}")

    async def check_availability(self, menu_item_id: str) -> dict[str, Any]:
        item = await self.get_food_details(menu_item_id)
        return {
            "menuItemId": item["id"],
            "name": item["name"],
            "isAvailable": item.get("isAvailable", False),
            "dailyRemainingQty": item.get("dailyRemainingQty"),
        }

    async def get_customization_options(self, menu_item_id: str) -> list[dict[str, Any]]:
        return await self._request("GET", f"/menu/items/{menu_item_id}/modifiers")

    async def add_to_cart(
        self,
        menu_item_id: str,
        quantity: int = 1,
        modifier_option_ids: Optional[list[str]] = None,
        special_instructions: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "menuItemId": menu_item_id,
            "quantity": quantity,
            "modifierOptionIds": modifier_option_ids or [],
        }
        if special_instructions is not None:
            payload["specialInstructions"] = special_instructions
        return await self._request("POST", "/cart/items", json_body=payload)

    async def update_cart(
        self,
        cart_item_id: str,
        quantity: Optional[int] = None,
        modifier_option_ids: Optional[list[str]] = None,
        special_instructions: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {}
        if quantity is not None:
            payload["quantity"] = quantity
        if modifier_option_ids is not None:
            payload["modifierOptionIds"] = modifier_option_ids
        if special_instructions is not None:
            payload["specialInstructions"] = special_instructions
        return await self._request("PATCH", f"/cart/items/{cart_item_id}", json_body=payload)

    async def remove_from_cart(self, cart_item_id: str) -> dict[str, Any]:
        return await self._request("DELETE", f"/cart/items/{cart_item_id}")

    async def get_cart_summary(self) -> dict[str, Any]:
        return await self._request("GET", "/cart")

    async def calculate_total(self) -> dict[str, Any]:
        cart = await self.get_cart_summary()
        return {
            "currency": cart["currency"],
            "subtotalMinor": cart["subtotalMinor"],
            "discountMinor": cart["discountMinor"],
            "taxMinor": cart["taxMinor"],
            "serviceChargeMinor": cart["serviceChargeMinor"],
            "totalMinor": cart["totalMinor"],
        }

    async def create_order(
        self,
        order_type: str = "TAKEAWAY",
        payment_method: str = "CASH",
        table_number: Optional[str] = None,
        delivery_address: Optional[str] = None,
        customer_notes: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "orderType": order_type,
            "channel": "AI_CHAT",
            "paymentMethod": payment_method,
        }
        if table_number is not None:
            payload["tableNumber"] = table_number
        if delivery_address is not None:
            payload["deliveryAddress"] = delivery_address
        if customer_notes is not None:
            payload["customerNotes"] = customer_notes
        if idempotency_key is not None:
            payload["idempotencyKey"] = idempotency_key
        return await self._request("POST", "/orders", json_body=payload)

    async def create_payment_session(self, order_id: str) -> dict[str, Any]:
        return await self._request("POST", "/payments/checkout", json_body={"orderId": order_id})

    async def apply_coupon(self, code: str) -> dict[str, Any]:
        return await self._request("POST", "/cart/coupon", json_body={"code": code})

    async def list_my_orders(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/orders")

    async def get_order_status(self, order_id: str) -> dict[str, Any]:
        normalized = order_id.strip()
        if normalized.isdigit():
            normalized = f"#{normalized}"
        return await self._request("GET", f"/orders/{normalized}")


TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "get_today_menu",
            "description": "Retrieve today's published restaurant menu with live prices.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_popular_dishes",
            "description": "Retrieve verified popular/best-selling dishes ranked by order volume and featured status.",
            "parameters": {
                "type": "object",
                "properties": {
                    "limit": {"type": "integer", "minimum": 1, "maximum": 10},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_meal_pairings",
            "description": "Suggest verified drinks or complementary dishes that pair well with a selected menu item.",
            "parameters": {
                "type": "object",
                "properties": {"menu_item_id": {"type": "string"}},
                "required": ["menu_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_active_promotions",
            "description": "Retrieve active coupons and restaurant promotions with discount percentages and minimum order thresholds.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_food",
            "description": "Search available meals by keyword, category, dietary tag, or max budget in minor units.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "category": {"type": "string"},
                    "dietary": {"type": "string"},
                    "max_price_minor": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_food_details",
            "description": "Retrieve ingredients, allergens, description, and price for a specific food item.",
            "parameters": {
                "type": "object",
                "properties": {"menu_item_id": {"type": "string"}},
                "required": ["menu_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_availability",
            "description": "Check live availability and remaining daily stock for a menu item.",
            "parameters": {
                "type": "object",
                "properties": {"menu_item_id": {"type": "string"}},
                "required": ["menu_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customization_options",
            "description": "Retrieve permitted portion sizes, toppings, spice levels, and modifier prices.",
            "parameters": {
                "type": "object",
                "properties": {"menu_item_id": {"type": "string"}},
                "required": ["menu_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_to_cart",
            "description": "Add a food item with validated modifiers and special instructions to the shared cart.",
            "parameters": {
                "type": "object",
                "properties": {
                    "menu_item_id": {"type": "string"},
                    "quantity": {"type": "integer", "minimum": 1},
                    "modifier_option_ids": {"type": "array", "items": {"type": "string"}},
                    "special_instructions": {"type": "string"},
                },
                "required": ["menu_item_id", "quantity"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_cart",
            "description": "Update quantity, modifiers, or instructions on an existing cart line item.",
            "parameters": {
                "type": "object",
                "properties": {
                    "cart_item_id": {"type": "string"},
                    "quantity": {"type": "integer"},
                    "modifier_option_ids": {"type": "array", "items": {"type": "string"}},
                    "special_instructions": {"type": "string"},
                },
                "required": ["cart_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "remove_from_cart",
            "description": "Remove an item from the shared cart.",
            "parameters": {
                "type": "object",
                "properties": {"cart_item_id": {"type": "string"}},
                "required": ["cart_item_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_cart_summary",
            "description": "Retrieve the current shared cart contents and line items.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate_total",
            "description": "Retrieve accurate subtotal, discount, tax, service charge, and total from the backend.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_order",
            "description": "Submit a customer-confirmed order. ONLY call after explicit customer confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order_type": {"type": "string", "enum": ["DINE_IN", "TAKEAWAY", "DELIVERY"]},
                    "payment_method": {"type": "string", "enum": ["ONLINE_CARD", "CASH", "COUNTER"]},
                    "table_number": {"type": "string"},
                    "delivery_address": {"type": "string"},
                    "customer_notes": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_payment_session",
            "description": "Create an online payment checkout session for a confirmed order.",
            "parameters": {
                "type": "object",
                "properties": {"order_id": {"type": "string"}},
                "required": ["order_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "apply_coupon",
            "description": "Apply a promo or coupon code (e.g. WELCOME10) to the current cart.",
            "parameters": {
                "type": "object",
                "properties": {"code": {"type": "string"}},
                "required": ["code"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_my_orders",
            "description": "Retrieve recent orders placed by the currently signed-in customer.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_order_status",
            "description": "Check live kitchen and payment status of a specific order by ID or order number (e.g. #1041).",
            "parameters": {
                "type": "object",
                "properties": {"order_id": {"type": "string"}},
                "required": ["order_id"],
            },
        },
    },
]
