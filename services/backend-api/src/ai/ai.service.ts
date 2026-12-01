import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { AiChatResponseDto } from '@restaurant/shared-types';
import type { AiChatRequestInput } from '@restaurant/validation';
import { CartService, type CartIdentity } from '../cart/cart.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
  ) {}

  async chat(
    identity: CartIdentity,
    authHeader: string | undefined,
    input: AiChatRequestInput,
  ): Promise<AiChatResponseDto> {
    const cart = await this.cartService.getOrCreateCart(identity);

    let conversation = input.conversationId
      ? await this.prisma.conversation.findUnique({ where: { id: input.conversationId } })
      : null;

    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: {
          branchId: cart.branchId,
          userId: identity.userId ?? null,
          sessionToken: cart.sessionToken,
        },
      });
    }

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'user',
        content: input.message,
      },
    });

    const history = await this.prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    const aiUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';
    let aiResult: AiChatResponseDto | null = null;
    let lastError: Error | null = null;

    const requestBody = JSON.stringify({
      conversationId: conversation.id,
      message: input.message,
      history: history.map((m) => ({
        role: m.role,
        content: m.content,
        cards: Array.isArray(m.cardsJson) ? m.cardsJson : undefined,
      })),
      orderType: input.orderType ?? 'TAKEAWAY',
      authHeader: authHeader ?? null,
      cartSessionToken: cart.sessionToken,
    });

    for (let attempt = 1; attempt <= 10; attempt++) {
      try {
        const response = await fetch(`${aiUrl}/agent/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: AbortSignal.timeout(30000),
        });

        if ([502, 503, 504].includes(response.status) && attempt < 10) {
          await new Promise((resolve) => setTimeout(resolve, 4500));
          continue;
        }
        if (!response.ok) {
          throw new Error(`AI service responded with ${response.status}`);
        }
        aiResult = (await response.json()) as AiChatResponseDto;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('connection error');
        if (attempt < 10) {
          await new Promise((resolve) => setTimeout(resolve, 4500));
          continue;
        }
      }
    }

    if (!aiResult) {
      throw new ServiceUnavailableException(
        `AI ordering assistant is currently unavailable (${lastError?.message ?? 'connection error'}). You can continue ordering through the traditional menu.`,
      );
    }

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: aiResult.reply,
        cardsJson: aiResult.cards as unknown as object,
      },
    });

    if (Array.isArray(aiResult.toolCallsExecuted)) {
      for (const toolName of aiResult.toolCallsExecuted) {
        await this.prisma.agentToolCall.create({
          data: {
            conversationId: conversation.id,
            toolName,
            success: true,
          },
        });
      }
    }

    const updatedCart = await this.cartService.getCart(identity);
    return {
      ...aiResult,
      conversationId: conversation.id,
      cart: updatedCart,
    };
  }

  async getConversation(id: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        toolCalls: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!conv) {
      throw new NotFoundException(`Conversation ${id} not found`);
    }
    return conv;
  }
}
