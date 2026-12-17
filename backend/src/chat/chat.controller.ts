import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getUserId } from '../common/user/user-id';
import { GeminiStreamInterrupted } from '../llm/gemini-stream';
import { ChatService } from './chat.service';
import { ChatHistoryService } from './chat-history.service';
import { AccountabilityNudgeService } from './accountability-nudge.service';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

type ChatRequest = {
  approvalId?: string;
  conversationId?: string;
  message: string;
  /** Prior turns in this conversation (optional). Current user message is always `message`. */
  history?: ChatMessage[];
};

type ChatResponse = {
  historyWarning?: string;
  reply: string;
  conversationId?: string;
  receipt?: {
    kind: string;
    title: string;
    detail?: string;
  };
  confirmPrompt?: {
    approvalId?: string;
    kind: string;
    confirmLabel: string;
    cancelLabel: string;
    confirmText: string;
    cancelText: string;
  };
};

type ChatHistoryResponse = {
  conversationId?: string;
  messages: ChatMessage[];
};

type ConversationListItem = {
  id: string;
  updatedAt: string;
  preview: string;
};

type ConversationListResponse = {
  conversations: ConversationListItem[];
};

type CreateConversationResponse = {
  conversationId: string;
};

type PatchConversationBody = {
  title?: string;
};

function normalizeHistory(raw: unknown): ChatMessage[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const out: ChatMessage[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if (role !== 'user' && role !== 'assistant') {
      continue;
    }
    if (typeof content !== 'string' || content.trim().length === 0) {
      continue;
    }
    out.push({ role, content });
  }
  return out.length > 0 ? out : undefined;
}

@Controller('chat')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly accountabilityNudge: AccountabilityNudgeService,
  ) {}

  /**
   * Soft empty-state accountability chip (feature #22).
   * Returns null suggestion when none / cooldown active.
   */
  @Get('accountability-nudge')
  async accountabilityNudgeSuggestion(@Req() req: Request): Promise<{
    suggestion: { memoryId: number; label: string; prompt: string } | null;
  }> {
    const userId = getUserId(req);
    const suggestion = await this.accountabilityNudge.getSuggestion(userId);
    return { suggestion };
  }

  @Get('history')
  async history(
    @Req() req: Request,
    @Query('conversationId') conversationIdRaw?: string,
  ): Promise<ChatHistoryResponse> {
    const userId = getUserId(req);
    const conversationId = (conversationIdRaw ?? '').trim();
    const history = await this.chatHistoryService.getConversationHistory(
      userId,
      conversationId || undefined,
    );
    if (!history) {
      return { messages: [] };
    }

    return {
      conversationId: history.conversationId,
      messages: history.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    };
  }

  @Get('conversations')
  async conversations(@Req() req: Request): Promise<ConversationListResponse> {
    const userId = getUserId(req);
    const rows = await this.chatHistoryService.listConversations(userId);
    return {
      conversations: rows.map((r) => ({
        id: r.id,
        updatedAt: r.updatedAt,
        preview: r.preview,
      })),
    };
  }

  @Post('conversations')
  async createConversation(
    @Req() req: Request,
  ): Promise<CreateConversationResponse> {
    const userId = getUserId(req);
    const id = await this.chatHistoryService.createEmptyConversation(userId);
    if (!id) {
      throw new BadRequestException('Could not create conversation');
    }
    return { conversationId: id };
  }

  @Patch('conversations/:conversationId')
  async patchConversation(
    @Req() req: Request,
    @Param('conversationId') conversationIdRaw: string,
    @Body() body: PatchConversationBody,
  ): Promise<{ ok: true }> {
    const userId = getUserId(req);
    const conversationId = (conversationIdRaw ?? '').trim();
    if (!conversationId) {
      throw new BadRequestException('conversationId is required');
    }
    const title = typeof body?.title === 'string' ? body.title : '';
    const ok = await this.chatHistoryService.updateConversationTitle(
      userId,
      conversationId,
      title,
    );
    if (!ok) {
      throw new NotFoundException('Conversation not found');
    }
    return { ok: true };
  }

  @Delete('conversations/:conversationId')
  async deleteConversation(
    @Req() req: Request,
    @Param('conversationId') conversationIdRaw: string,
  ): Promise<{ ok: true }> {
    const userId = getUserId(req);
    const conversationId = (conversationIdRaw ?? '').trim();
    if (!conversationId) {
      throw new BadRequestException('conversationId is required');
    }
    const ok = await this.chatHistoryService.deleteConversation(
      userId,
      conversationId,
    );
    if (!ok) {
      throw new NotFoundException('Conversation not found');
    }
    return { ok: true };
  }

  @Post('stream')
  async chatStream(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: ChatRequest,
  ): Promise<void> {
    const message = (body?.message ?? '').trim();
    if (!message) {
      res.status(400).json({ error: 'Please send a message.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ started: true })}\n\n`);

    const userId = getUserId(req);
    const conversationId = (body?.conversationId ?? '').trim();
    const history = normalizeHistory(body?.history);

    /*
     * Stop button aborts the browser fetch. Abort the in-flight Gemini
     * stream too, or the server finishes a full reply, saves it, and the
     * next "continue" turn looks duplicated against the partial UI text.
     */
    const abortController = new AbortController();
    const onClientClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    // The POST body has already been consumed. Its close event does not
    // describe the lifetime of the outgoing SSE response.
    res.once('close', onClientClose);

    try {
      if (res.destroyed) return;
      const result = await this.chatService.replyTo(
        userId,
        message,
        history,
        conversationId,
        (chunk: string) => {
          if (!abortController.signal.aborted && !res.writableEnded) {
            res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
          }
        },
        abortController.signal,
        (label: string) => {
          if (!abortController.signal.aborted && !res.writableEnded) {
            res.write(`data: ${JSON.stringify({ status: { label } })}\n\n`);
          }
        },
        body.approvalId,
      );

      if (abortController.signal.aborted || res.writableEnded) {
        return;
      }

      if (result.receipt) {
        res.write(`data: ${JSON.stringify({ receipt: result.receipt })}\n\n`);
      }

      if (result.confirmPrompt) {
        res.write(
          `data: ${JSON.stringify({
            confirmPrompt: result.confirmPrompt,
          })}\n\n`,
        );
      }

      res.write(
        `data: ${JSON.stringify({
          done: true,
          historyWarning: result.historyWarning,
          conversationId: result.conversationId,
        })}\n\n`,
      );
      res.end();
    } catch (err: unknown) {
      if (abortController.signal.aborted || res.writableEnded) {
        return;
      }
      const errorMessage =
        err instanceof Error ? err.message : 'An error occurred';
      res.write(
        `data: ${JSON.stringify({ error: errorMessage, interrupted: err instanceof GeminiStreamInterrupted })}\n\n`,
      );
      res.end();
    } finally {
      res.off('close', onClientClose);
    }
  }

  @Post()
  async chat(
    @Req() req: Request,
    @Body() body: ChatRequest,
  ): Promise<ChatResponse> {
    const message = (body?.message ?? '').trim();
    if (!message) {
      return { reply: 'Please send a message.' };
    }

    const userId = getUserId(req);
    const conversationId = (body?.conversationId ?? '').trim();
    const history = normalizeHistory(body?.history);
    return this.chatService.replyTo(
      userId,
      message,
      history,
      conversationId,
      undefined,
      undefined,
      undefined,
      body.approvalId,
    );
  }
}
