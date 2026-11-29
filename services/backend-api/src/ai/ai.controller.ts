import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { AiChatRequestSchema, type AiChatRequestInput } from '@restaurant/validation';
import type { Request, Response } from 'express';
import { OptionalJwtAuthGuard } from '../auth/jwt.strategy';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AiService } from './ai.service';

@ApiTags('AI Ordering')
@ApiHeader({ name: 'x-cart-session', required: false })
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  @UseGuards(OptionalJwtAuthGuard)
  async chat(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe(AiChatRequestSchema)) body: AiChatRequestInput,
  ) {
    const user = (req as Request & { user?: { userId?: string } }).user;
    const sessionHeader = req.headers['x-cart-session'];
    const authHeader = req.headers.authorization;

    const result = await this.aiService.chat(
      {
        userId: user?.userId,
        sessionToken: typeof sessionHeader === 'string' && sessionHeader.length > 0 ? sessionHeader : undefined,
      },
      authHeader,
      body,
    );

    if (result.cart?.sessionToken) {
      res.setHeader('x-cart-session', result.cart.sessionToken);
    }
    return result;
  }

  @Get('conversations/:id')
  getConversation(@Param('id') id: string) {
    return this.aiService.getConversation(id);
  }
}
