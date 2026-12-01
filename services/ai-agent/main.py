from typing import Any, Optional
from fastapi import FastAPI
from pydantic import BaseModel

from config import load_env_files, resolve_llm_config
from agents.orchestrator import run_conversational_agent

load_env_files()

app = FastAPI(title="Restaurant AI Ordering Agent", version="1.0.0")


class ChatMessage(BaseModel):
    role: str
    content: str
    cards: Optional[list[dict[str, Any]]] = None


class AgentChatRequest(BaseModel):
    conversationId: str
    message: str
    history: list[ChatMessage] = []
    orderType: str = "TAKEAWAY"
    authHeader: Optional[str] = None
    cartSessionToken: Optional[str] = None


@app.get("/health")
def health():
    llm = resolve_llm_config()
    return {
        "status": "ok",
        "service": "ai-agent",
        "llmConfigured": llm.configured,
        "llmProvider": llm.provider,
        "llmModel": llm.model,
    }


@app.post("/agent/chat")
async def agent_chat(payload: AgentChatRequest):
    return await run_conversational_agent(
        conversation_id=payload.conversationId,
        message=payload.message,
        history=[m.model_dump() for m in payload.history],
        order_type=payload.orderType,
        auth_header=payload.authHeader,
        cart_session_token=payload.cartSessionToken,
    )
