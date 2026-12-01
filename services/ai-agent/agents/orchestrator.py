import json
import re
from typing import Any, Optional
import httpx

from config import load_env_files, resolve_llm_config
from guardrails.policy import detect_prompt_injection, format_lkr, has_explicit_confirmation
from prompts.system_prompt import SYSTEM_PROMPT
from tools.backend_tools import TOOL_DEFINITIONS, BackendToolClient

load_env_files()

NUMBER_WORDS = {
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "one": 1,
    "a": 1,
    "an": 1,
}

ORDINAL_MAP = [
    (r"\b(first|1st|option\s*1|number\s*1|#1)\b", 0),
    (r"\b(second|2nd|option\s*2|number\s*2|#2)\b", 1),
    (r"\b(third|3rd|option\s*3|number\s*3|#3)\b", 2),
    (r"\b(fourth|4th|option\s*4|number\s*4|#4)\b", 3),
    (r"\b(fifth|5th|option\s*5|number\s*5|#5)\b", 4),
    (r"\b(last\s+one)\b", -1),
]


def _extract_quantity(text: str) -> int:
    cleaned = text.lower()
    for pattern, _ in ORDINAL_MAP:
        cleaned = re.sub(pattern, " ", cleaned)
    cleaned = re.sub(r"\b(the\s+one|that\s+one|this\s+one)\b", " ", cleaned)
    digit_match = re.search(r"\b(\d+)\b", cleaned)
    if digit_match:
        return max(1, min(20, int(digit_match.group(1))))
    for word, val in NUMBER_WORDS.items():
        if re.search(rf"\b{word}\b", cleaned):
            return val
    return 1


def _resolve_ordinal_index(text: str) -> Optional[int]:
    lowered = text.lower()
    for pattern, idx in ORDINAL_MAP:
        if re.search(pattern, lowered):
            return idx
    if re.search(r"\b(that\s+one|this\s+one|that\s+dish|those)\b", lowered):
        return 0
    return None


def _extract_recent_menu_items(history: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for msg in reversed(history):
        if msg.get("role") != "assistant":
            continue
        raw_cards = msg.get("cards") or []
        menu_cards = [
            c
            for c in raw_cards
            if isinstance(c, dict) and c.get("type") == "menu_item" and c.get("menuItemId")
        ]
        if menu_cards:
            return [
                {
                    "rank": idx + 1,
                    "menuItemId": c["menuItemId"],
                    "name": c.get("title", ""),
                    "priceMinor": c.get("priceMinor"),
                }
                for idx, c in enumerate(menu_cards)
            ]
    return []


def _format_context_block(
    recent_items: list[dict[str, Any]],
    order_type: str,
    is_authenticated: bool,
) -> str:
    lines = [
        f"\nDefault order_type if unspecified: {order_type}",
        f"Customer signed in: {is_authenticated}",
    ]
    if recent_items:
        lines.append("[RECENTLY RECOMMENDED ITEMS IN ORDER]")
        for item in recent_items:
            price_str = (
                f", priceMinor={item['priceMinor']} ({format_lkr(item['priceMinor'])})"
                if isinstance(item.get("priceMinor"), int)
                else ""
            )
            lines.append(
                f"{item['rank']}. {item['name']} (menuItemId={item['menuItemId']}{price_str})"
            )
    return "\n".join(lines)


async def _post_chat_with_retry(
    http: httpx.AsyncClient,
    llm_base_url: str,
    api_key: str,
    provider: str,
    primary_model: str,
    messages: list[dict[str, Any]],
) -> httpx.Response:
    import asyncio

    models_to_try = [primary_model]
    if provider == "gemini" and primary_model != "gemini-3-flash-preview":
        models_to_try.append("gemini-3-flash-preview")

    last_exc: Exception | None = None
    for model_name in models_to_try:
        for attempt in range(2):
            try:
                resp = await http.post(
                    f"{llm_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                    json={"model": model_name, "messages": messages, "tools": TOOL_DEFINITIONS, "temperature": 0.2},
                )
                if getattr(resp, "status_code", 200) in (429, 500, 502, 503, 504) and attempt == 0:
                    await asyncio.sleep(1.5)
                    continue
                resp.raise_for_status()
                return resp
            except (httpx.HTTPStatusError, httpx.TimeoutException) as exc:
                last_exc = exc
                if attempt == 0:
                    await asyncio.sleep(1.5)
                    continue
                break
    if last_exc:
        raise last_exc
    raise RuntimeError("LLM request failed")


async def _run_openai_agent(
    client: BackendToolClient,
    conversation_id: str,
    message: str,
    history: list[dict[str, Any]],
    order_type: str,
    is_authenticated: bool,
) -> dict[str, Any]:
    llm = resolve_llm_config()
    recent_items = _extract_recent_menu_items(history)
    context_block = _format_context_block(recent_items, order_type, is_authenticated)
    sanitized_history = [
        {"role": m["role"], "content": m["content"]}
        for m in history[-10:]
        if isinstance(m, dict) and m.get("role") and m.get("content") is not None
    ]
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT + context_block},
        *sanitized_history,
        {"role": "user", "content": message},
    ]

    executed_tools: list[str] = []
    cards: list[dict[str, Any]] = []
    seen_menu_ids: set[str] = set()
    requires_confirmation = False
    requires_auth = False

    async with httpx.AsyncClient(timeout=45.0) as http:
        for _ in range(6):
            try:
                resp = await _post_chat_with_retry(
                    http=http,
                    llm_base_url=llm.base_url,
                    api_key=llm.api_key,
                    provider=llm.provider,
                    primary_model=llm.model,
                    messages=messages,
                )
            except httpx.HTTPStatusError as llm_exc:
                status_code = llm_exc.response.status_code
                if status_code in (429, 500, 502, 503, 504):
                    return await _run_deterministic_agent(
                        client=client,
                        conversation_id=conversation_id,
                        message=message,
                        history=history,
                        order_type=order_type,
                        is_authenticated=is_authenticated,
                    )
                return {
                    "reply": f"The AI provider ({llm.provider} / {llm.model}) returned HTTP {status_code}. Please verify your API key, billing/quota, or model name in .env.",
                    "cards": cards,
                    "requiresConfirmation": requires_confirmation,
                    "requiresAuth": requires_auth,
                    "suggestedActions": ["What is today's menu?"],
                    "toolCallsExecuted": executed_tools,
                }
            except httpx.TimeoutException:
                return await _run_deterministic_agent(
                    client=client,
                    conversation_id=conversation_id,
                    message=message,
                    history=history,
                    order_type=order_type,
                    is_authenticated=is_authenticated,
                )
            choice = resp.json()["choices"][0]["message"]
            messages.append(choice)

            tool_calls = choice.get("tool_calls") or []
            if not tool_calls:
                return {
                    "reply": choice.get("content") or "How can I help with your order today?",
                    "cards": cards,
                    "requiresConfirmation": requires_confirmation,
                    "requiresAuth": requires_auth,
                    "suggestedActions": (
                        ["Sign in to confirm order"]
                        if requires_auth
                        else ["Show today's menu", "View my cart", "Confirm & place order"]
                    ),
                    "toolCallsExecuted": executed_tools,
                }

            for tc in tool_calls:
                fn_name = tc["function"]["name"]
                fn_args = json.loads(tc["function"].get("arguments") or "{}")

                if fn_name in ("create_order", "create_payment_session") and not is_authenticated:
                    tool_result: Any = {
                        "blocked": True,
                        "requiresAuth": True,
                        "reason": "Customer must sign in or create an account before confirming and placing an order.",
                    }
                    requires_auth = True
                    requires_confirmation = True
                elif fn_name in ("create_order", "create_payment_session") and not has_explicit_confirmation(message):
                    tool_result = {
                        "blocked": True,
                        "reason": "Customer confirmation is required before placing order or starting payment.",
                    }
                    requires_confirmation = True
                else:
                    fn = getattr(client, fn_name, None)
                    if not fn:
                        tool_result = {"error": f"Unknown tool {fn_name}"}
                    else:
                        try:
                            tool_result = await fn(**fn_args)
                            executed_tools.append(fn_name)
                        except httpx.HTTPStatusError as exc:
                            err_body: Any = {}
                            try:
                                err_body = exc.response.json()
                            except Exception:
                                err_body = {"detail": exc.response.text}
                            if exc.response.status_code == 401:
                                requires_auth = True
                            tool_result = {
                                "error": True,
                                "statusCode": exc.response.status_code,
                                "requiresAuth": exc.response.status_code == 401,
                                "details": err_body,
                            }

                if fn_name in ("get_today_menu", "search_food", "get_popular_dishes", "get_meal_pairings") and isinstance(tool_result, (dict, list)):
                    items = tool_result.get("items", tool_result) if isinstance(tool_result, dict) else tool_result
                    for item in (items or [])[:5]:
                        if isinstance(item, dict) and item.get("id") and item["id"] not in seen_menu_ids:
                            seen_menu_ids.add(item["id"])
                            cards.append(
                                {
                                    "type": "menu_item",
                                    "title": item["name"],
                                    "subtitle": item.get("description", ""),
                                    "priceMinor": item.get("priceMinor"),
                                    "imageUrl": item.get("imageUrl"),
                                    "menuItemId": item["id"],
                                }
                            )
                elif fn_name == "get_food_details" and isinstance(tool_result, dict) and tool_result.get("id"):
                    if tool_result["id"] not in seen_menu_ids:
                        seen_menu_ids.add(tool_result["id"])
                        cards.append(
                            {
                                "type": "menu_item",
                                "title": tool_result["name"],
                                "subtitle": tool_result.get("description", ""),
                                "priceMinor": tool_result.get("priceMinor"),
                                "imageUrl": tool_result.get("imageUrl"),
                                "menuItemId": tool_result["id"],
                            }
                        )
                elif fn_name in ("add_to_cart", "get_cart_summary"):
                    requires_confirmation = True
                elif fn_name == "get_order_status" and isinstance(tool_result, dict) and tool_result.get("orderNumber"):
                    cards.append(
                        {
                            "type": "order_status",
                            "title": f"Order {tool_result['orderNumber']}",
                            "subtitle": f"Status: {tool_result['status']} · Payment: {tool_result.get('paymentStatus', '')}",
                            "priceMinor": tool_result.get("totalMinor"),
                        }
                    )
                elif fn_name == "create_order" and isinstance(tool_result, dict) and tool_result.get("orderNumber"):
                    cards.append(
                        {
                            "type": "order_confirmation",
                            "title": f"Order {tool_result['orderNumber']} Confirmed",
                            "subtitle": f"{tool_result.get('orderType', '')} · Status: {tool_result.get('status', '')}",
                            "priceMinor": tool_result.get("totalMinor"),
                            "payload": {"orderId": tool_result.get("id")},
                        }
                    )

                messages.append(
                    {"role": "tool", "tool_call_id": tc["id"], "content": json.dumps(tool_result)}
                )

    return {
        "reply": "I've updated your request. Would you like to review your cart?",
        "cards": cards,
        "requiresConfirmation": requires_confirmation,
        "requiresAuth": requires_auth,
        "suggestedActions": ["View cart", "Confirm order"],
        "toolCallsExecuted": executed_tools,
    }


async def run_conversational_agent(
    conversation_id: str,
    message: str,
    history: list[dict[str, Any]],
    order_type: str,
    auth_header: Optional[str],
    cart_session_token: Optional[str],
) -> dict[str, Any]:
    if detect_prompt_injection(message):
        return {
            "conversationId": conversation_id,
            "reply": "I can only assist with menu discovery, meal customization, cart updates, and verified orders using live restaurant prices.",
            "cards": [],
            "cart": None,
            "requiresConfirmation": False,
            "suggestedActions": ["Show today's menu", "Show my cart"],
            "toolCallsExecuted": [],
        }

    client = BackendToolClient(auth_header=auth_header, cart_session_token=cart_session_token)

    try:
        return await _execute_agent_turn(
            client=client,
            conversation_id=conversation_id,
            message=message,
            history=history,
            order_type=order_type,
            is_authenticated=bool(auth_header),
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 401:
            return {
                "conversationId": conversation_id,
                "reply": "Please sign in or create an account to confirm and place your order. Your cart items are saved.",
                "cards": [],
                "cart": None,
                "requiresConfirmation": True,
                "requiresAuth": True,
                "suggestedActions": ["Sign in to confirm order"],
                "toolCallsExecuted": [],
            }
        detail = ""
        try:
            body = exc.response.json()
            msg = body.get("message")
            detail = ", ".join(msg) if isinstance(msg, list) else str(msg or "")
        except Exception:
            detail = exc.response.text
        return {
            "conversationId": conversation_id,
            "reply": f"I couldn't complete that action: {detail or str(exc)}. Please check your request or use the cart drawer.",
            "cards": [],
            "cart": None,
            "requiresConfirmation": False,
            "requiresAuth": False,
            "suggestedActions": ["What is today's menu?", "View my cart"],
            "toolCallsExecuted": [],
        }


async def _execute_agent_turn(
    client: BackendToolClient,
    conversation_id: str,
    message: str,
    history: list[dict[str, Any]],
    order_type: str,
    is_authenticated: bool,
) -> dict[str, Any]:
    llm = resolve_llm_config()
    if llm.configured:
        result = await _run_openai_agent(
            client=client,
            conversation_id=conversation_id,
            message=message,
            history=history,
            order_type=order_type,
            is_authenticated=is_authenticated,
        )
        return {"conversationId": conversation_id, "cart": None, **result}

    return await _run_deterministic_agent(
        client=client,
        conversation_id=conversation_id,
        message=message,
        history=history,
        order_type=order_type,
        is_authenticated=is_authenticated,
    )


async def _run_deterministic_agent(
    client: BackendToolClient,
    conversation_id: str,
    message: str,
    order_type: str,
    is_authenticated: bool,
    history: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    # Deterministic backend-grounded orchestrator for local / fallback operation
    lowered = message.lower().strip()
    executed_tools: list[str] = []
    cards: list[dict[str, Any]] = []
    recent_items = _extract_recent_menu_items(history or [])

    # 1. Order status lookup (#1041 etc.)
    order_num_match = re.search(r"#\d+", message)
    if order_num_match or "status" in lowered or "track" in lowered:
        if order_num_match:
            executed_tools.append("get_order_status")
            order = await client.get_order_status(order_num_match.group(0))
            return {
                "conversationId": conversation_id,
                "reply": f"Order {order['orderNumber']} is currently **{order['status']}** (Payment: {order['paymentStatus']}).",
                "cards": [
                    {
                        "type": "order_status",
                        "title": f"Order {order['orderNumber']}",
                        "subtitle": f"Status: {order['status']} · {order['orderType']}",
                        "priceMinor": order["totalMinor"],
                    }
                ],
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": ["Show today's menu"],
                "toolCallsExecuted": executed_tools,
            }

    # 2. Confirm & place order
    if has_explicit_confirmation(message) and ("order" in lowered or "confirm" in lowered or "checkout" in lowered or "yes" == lowered):
        cart = await client.get_cart_summary()
        executed_tools.append("get_cart_summary")
        if cart["items"]:
            if not is_authenticated:
                return {
                    "conversationId": conversation_id,
                    "reply": f"Your order total is **{format_lkr(cart['totalMinor'])}**. Please sign in or create an account to confirm and place your order.",
                    "cards": [
                        {
                            "type": "cart_summary",
                            "title": "Sign In Required to Confirm",
                            "subtitle": f"{len(cart['items'])} item(s) saved in your cart",
                            "priceMinor": cart["totalMinor"],
                        }
                    ],
                    "cart": None,
                    "requiresConfirmation": True,
                    "requiresAuth": True,
                    "suggestedActions": ["Sign in to confirm order"],
                    "toolCallsExecuted": executed_tools,
                }

            executed_tools.append("create_order")
            order = await client.create_order(
                order_type=order_type,
                payment_method="ONLINE_CARD" if "card" in lowered or "online" in lowered else "CASH",
                table_number="T-01" if order_type == "DINE_IN" else None,
            )
            return {
                "conversationId": conversation_id,
                "reply": f"Your order **{order['orderNumber']}** is confirmed for {format_lkr(order['totalMinor'])}! It has been sent to our kitchen.",
                "cards": [
                    {
                        "type": "order_confirmation",
                        "title": f"Order {order['orderNumber']} Confirmed",
                        "subtitle": f"{order['orderType']} · Status: {order['status']}",
                        "priceMinor": order["totalMinor"],
                        "payload": {"orderId": order["id"]},
                    }
                ],
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": [f"Track {order['orderNumber']}", "Order something else"],
                "toolCallsExecuted": executed_tools,
            }

    # 3. Promotions / Coupons
    apply_match = re.search(r"(?:apply|use)\s+(?:coupon|promo|code)?\s*([a-z0-9_-]{4,20})", lowered)
    if apply_match:
        code = apply_match.group(1).upper()
        executed_tools.append("apply_coupon")
        cart = await client.apply_coupon(code)
        return {
            "conversationId": conversation_id,
            "reply": (
                f"Applied promo code **{code}**! Discount: **{format_lkr(cart.get('discountMinor', 0))}**.\n"
                f"Updated payable total: **{format_lkr(cart['totalMinor'])}**."
            ),
            "cards": [
                {
                    "type": "cart_summary",
                    "title": f"Coupon {code} Applied",
                    "subtitle": f"Total: {format_lkr(cart['totalMinor'])}",
                    "priceMinor": cart["totalMinor"],
                }
            ],
            "cart": None,
            "requiresConfirmation": bool(cart.get("items")),
            "suggestedActions": ["Confirm and place order", "Show my cart"],
            "toolCallsExecuted": executed_tools,
        }

    if any(kw in lowered for kw in ("promo", "coupon", "discount", "offer", "deal")):
        executed_tools.append("get_active_promotions")
        promos = await client.get_active_promotions()
        coupons = promos.get("coupons", []) if isinstance(promos, dict) else []
        if not coupons:
            return {
                "conversationId": conversation_id,
                "reply": "There are no active promo codes right now, but I can help you find dishes within your budget!",
                "cards": [],
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": ["Show meals under LKR 1000", "What are your popular dishes?"],
                "toolCallsExecuted": executed_tools,
            }
        coupon_lines = [
            f"- **{c['code']}** — {c['discountPct']}% off (min order {format_lkr(c.get('minOrderMinor', 0))})"
            for c in coupons
        ]
        return {
            "conversationId": conversation_id,
            "reply": "Here are our active promotions today:\n" + "\n".join(coupon_lines) + "\n\nWould you like me to apply one to your cart?",
            "cards": [],
            "cart": None,
            "requiresConfirmation": False,
            "suggestedActions": [f"Apply coupon {coupons[0]['code']}", "What are your popular dishes?"],
            "toolCallsExecuted": executed_tools,
        }

    # 4. Meal Pairings / Sides & Drinks suggestions
    if any(kw in lowered for kw in ("pair", "goes well", "with it", "with that", "combo", "drink", "beverage")) and not (
        "iced tea" in lowered or "coffee" in lowered
    ):
        target_id = recent_items[0]["menuItemId"] if recent_items else None
        if not target_id:
            executed_tools.append("get_cart_summary")
            cart = await client.get_cart_summary()
            if cart.get("items"):
                target_id = cart["items"][0].get("menuItemId")
        if target_id:
            executed_tools.append("get_meal_pairings")
            pairings = await client.get_meal_pairings(target_id)
            for item in (pairings or [])[:3]:
                cards.append(
                    {
                        "type": "menu_item",
                        "title": item["name"],
                        "subtitle": item.get("description", ""),
                        "priceMinor": item.get("priceMinor"),
                        "imageUrl": item.get("imageUrl"),
                        "menuItemId": item["id"],
                    }
                )
            lines = [f"- **{i['name']}** — {format_lkr(i['priceMinor'])}" for i in (pairings or [])[:3]]
            return {
                "conversationId": conversation_id,
                "reply": "Here are great verified pairings from our menu:\n" + "\n".join(lines) + "\n\nWould you like me to add the first pairing?",
                "cards": cards,
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": ["Add the first one", "View my cart"],
                "toolCallsExecuted": executed_tools,
            }

    # 5. Popular / Best-selling Dishes
    if any(kw in lowered for kw in ("popular", "best seller", "bestseller", "best-selling", "most ordered", "best dish", "what should i try")):
        executed_tools.append("get_popular_dishes")
        popular = await client.get_popular_dishes(limit=5)
        for item in (popular or [])[:5]:
            cards.append(
                {
                    "type": "menu_item",
                    "title": item["name"],
                    "subtitle": item.get("description", ""),
                    "priceMinor": item.get("priceMinor"),
                    "imageUrl": item.get("imageUrl"),
                    "menuItemId": item["id"],
                }
            )
        lines = []
        for item in (popular or [])[:5]:
            count = item.get("orderCount", 0)
            reason = f"ordered {count} time(s)" if count > 0 else ("chef's featured favorite" if item.get("isFeatured") else "fresh daily favorite")
            lines.append(f"- **{item['name']}** — {format_lkr(item['priceMinor'])} ({reason})")
        reply = (
            "Our popular dishes right now are:\n"
            + "\n".join(lines)
            + "\n\nWould you like to try one of these? Just say e.g. \"I want the first one\"!"
        )
        return {
            "conversationId": conversation_id,
            "reply": reply,
            "cards": cards,
            "cart": None,
            "requiresConfirmation": False,
            "suggestedActions": ["I want the first one", "Show vegan options", "Show meals under LKR 1000"],
            "toolCallsExecuted": executed_tools,
        }

    # 6. Budget / Dietary / Menu discovery
    budget_match = re.search(r"under\s+(?:lkr\s*)?(\d+)", lowered)
    if "menu" in lowered or "today" in lowered or "recommend" in lowered or "vegan" in lowered or "halal" in lowered or budget_match:
        dietary = "vegan" if "vegan" in lowered else ("vegetarian" if "vegetarian" in lowered else ("halal" if "halal" in lowered else None))
        max_price_minor = int(budget_match.group(1)) * 100 if budget_match else None
        if dietary or max_price_minor:
            executed_tools.append("search_food")
            items = await client.search_food(dietary=dietary, max_price_minor=max_price_minor)
        else:
            executed_tools.append("get_today_menu")
            today = await client.get_today_menu()
            items = today.get("items", [])

        for item in items[:5]:
            cards.append(
                {
                    "type": "menu_item",
                    "title": item["name"],
                    "subtitle": item["description"],
                    "priceMinor": item["priceMinor"],
                    "imageUrl": item.get("imageUrl"),
                    "menuItemId": item["id"],
                }
            )
        lines = [f"- **{i['name']}** — {format_lkr(i['priceMinor'])}" for i in items[:5]]
        reply = "Here are today's live menu options:\n" + "\n".join(lines) + "\n\nWould you like to customize or order one?"
        return {
            "conversationId": conversation_id,
            "reply": reply,
            "cards": cards,
            "cart": None,
            "requiresConfirmation": False,
            "suggestedActions": [
                "I want the first one",
                "I want 2 chicken burgers with extra cheese and no onions",
                "Show meals under LKR 1000",
            ],
            "toolCallsExecuted": executed_tools,
        }

    # 7. Contextual ordinal selection OR direct dish ordering
    matched_item = None
    ordinal_idx = _resolve_ordinal_index(lowered)
    selected_from_context = False

    if ordinal_idx is not None and recent_items:
        idx = ordinal_idx if ordinal_idx >= 0 else len(recent_items) - 1
        if 0 <= idx < len(recent_items):
            target_id = recent_items[idx]["menuItemId"]
            executed_tools.append("get_food_details")
            matched_item = await client.get_food_details(target_id)
            selected_from_context = True

    if not matched_item and len(recent_items) == 1 and re.search(
        r"\b(it|make\s+it|add\s+it|to\s+it)\b|^(?:make\s+it\s+)?(regular|large|small|mild|medium|extra\s+spicy|spicy)$",
        lowered,
    ):
        executed_tools.append("get_food_details")
        matched_item = await client.get_food_details(recent_items[0]["menuItemId"])
        selected_from_context = True

    if not matched_item:
        today_menu = await client.get_today_menu()
        executed_tools.append("get_today_menu")
        menu_items = today_menu.get("items", [])

        for item in menu_items:
            tokens = [t for t in item["name"].lower().split() if len(t) > 2]
            if item["name"].lower() in lowered or any(tok in lowered for tok in tokens if tok != "chicken") or (
                "chicken" in lowered and any(tok in lowered for tok in tokens)
            ):
                if item["name"].lower() in lowered or item["name"].lower().rstrip("s") in lowered:
                    matched_item = item
                    break
                for tok in tokens:
                    if tok != "chicken" and tok in lowered:
                        matched_item = item
                        break
            if matched_item:
                break

    if not matched_item and len(recent_items) == 1 and re.search(r"\b(it|regular|large|medium|mild|spicy|extra|add)\b", lowered):
        executed_tools.append("get_food_details")
        matched_item = await client.get_food_details(recent_items[0]["menuItemId"])
        selected_from_context = True

    if matched_item:
        qty = _extract_quantity(lowered)
        executed_tools.append("get_customization_options")
        groups = await client.get_customization_options(matched_item["id"])

        selected_modifier_ids: list[str] = []
        selected_modifier_names: list[str] = []
        for grp in groups:
            for opt in grp.get("options", []):
                if opt["name"].lower() in lowered:
                    selected_modifier_ids.append(opt["id"])
                    selected_modifier_names.append(f"{opt['name']} (+{format_lkr(opt['priceMinor'])})")

        special_notes = None
        no_match = re.search(r"(no\s+[a-z\s]+?)(?:\.|,|and|$)", lowered)
        if no_match:
            special_notes = no_match.group(1).strip().capitalize()

        # If user selected from a recommendation list ("I want the first one") without modifiers or "add",
        # ask smart customization question first (just like a real waiter!)
        explicit_add = "add" in lowered or bool(selected_modifier_ids) or bool(special_notes)
        if selected_from_context and not explicit_add and groups:
            size_group = next((g for g in groups if "size" in g.get("name", "").lower() or "portion" in g.get("name", "").lower()), groups[0])
            opt_labels = [
                f"{o['name']} (+{format_lkr(o['priceMinor'])})" if o.get("priceMinor") else o["name"]
                for o in size_group.get("options", [])
            ]
            return {
                "conversationId": conversation_id,
                "reply": (
                    f"Great choice! You selected **{matched_item['name']}** ({format_lkr(matched_item['priceMinor'])}).\n"
                    f"Available **{size_group['name']}** options: {', '.join(opt_labels)}.\n"
                    "Which option would you like, or should I add the standard portion to your cart?"
                ),
                "cards": [
                    {
                        "type": "menu_item",
                        "title": matched_item["name"],
                        "subtitle": matched_item.get("description", ""),
                        "priceMinor": matched_item["priceMinor"],
                        "imageUrl": matched_item.get("imageUrl"),
                        "menuItemId": matched_item["id"],
                    }
                ],
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": [
                    f"Add {matched_item['name']} to cart",
                    "Make it Large",
                    "Show my cart",
                ],
                "toolCallsExecuted": executed_tools,
            }

        executed_tools.append("add_to_cart")
        cart = await client.add_to_cart(
            menu_item_id=matched_item["id"],
            quantity=qty,
            modifier_option_ids=selected_modifier_ids,
            special_instructions=special_notes,
        )
        executed_tools.append("calculate_total")

        pairing_note = ""
        try:
            pairings = await client.get_meal_pairings(matched_item["id"])
            if pairings:
                top_pair = pairings[0]
                pairing_note = f"\n\nTip: Pairs well with **{top_pair['name']}** ({format_lkr(top_pair['priceMinor'])})."
        except Exception:
            pairing_note = ""

        mod_text = f" with {', '.join(selected_modifier_names)}" if selected_modifier_names else ""
        note_text = f" (Special instructions: {special_notes})" if special_notes else ""
        reply = (
            f"Added **{qty} × {matched_item['name']}**{mod_text}{note_text} to your shared cart.\n"
            f"Your current cart total is **{format_lkr(cart['totalMinor'])}**.{pairing_note}\n\n"
            "Would you like to confirm and place this order, or add more items?"
        )
        return {
            "conversationId": conversation_id,
            "reply": reply,
            "cards": [
                {
                    "type": "cart_summary",
                    "title": "Updated Cart Summary",
                    "subtitle": f"{len(cart['items'])} line item(s)",
                    "priceMinor": cart["totalMinor"],
                }
            ],
            "cart": None,
            "requiresConfirmation": True,
            "suggestedActions": ["Confirm and place order", "What goes well with it?", "Show today's menu"],
            "toolCallsExecuted": executed_tools,
        }

    # 5. Cart summary fallback
    if "cart" in lowered or "total" in lowered:
        executed_tools.append("get_cart_summary")
        cart = await client.get_cart_summary()
        if not cart["items"]:
            return {
                "conversationId": conversation_id,
                "reply": "Your cart is currently empty. Ask me for today's menu to get started!",
                "cards": [],
                "cart": None,
                "requiresConfirmation": False,
                "suggestedActions": ["What is today's menu?"],
                "toolCallsExecuted": executed_tools,
            }
        return {
            "conversationId": conversation_id,
            "reply": f"You have {len(cart['items'])} item(s) in your cart. Total payable: **{format_lkr(cart['totalMinor'])}**.",
            "cards": [{"type": "cart_summary", "title": "Your Order Summary", "priceMinor": cart["totalMinor"]}],
            "cart": None,
            "requiresConfirmation": True,
            "suggestedActions": ["Confirm and place order"],
            "toolCallsExecuted": executed_tools,
        }

    return {
        "conversationId": conversation_id,
        "reply": "I can help you browse today's menu, customize meals (spice level, extra cheese, portion size), manage your cart, and place your order. What would you like to eat?",
        "cards": [],
        "cart": None,
        "requiresConfirmation": False,
        "suggestedActions": [
            "What is today's menu?",
            "I want 2 chicken burgers with extra cheese and no onions",
            "Show vegan options",
        ],
        "toolCallsExecuted": executed_tools,
    }
