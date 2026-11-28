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
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { getUserId } from '../common/user/user-id';
import { MemoryService } from './memory.service';

type MemoryWriteRequest = {
  content: string;
};

type MemoryWriteResponse = {
  id: number;
};

type MemorySearchRequest = {
  query: string;
  topK?: number;
};

type MemorySearchResponse = {
  results: Array<{
    id: number;
    content: string;
    createdAt: string;
    distance: number;
  }>;
};

type MemoryListResponse = {
  memories: Array<{
    id: number;
    content: string;
    createdAt: string;
  }>;
};

type MemoryPatchBody = {
  content?: string;
};

@Controller('memory')
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  /** User-scoped list for the memory browser UI. */
  @Get()
  async list(@Req() req: Request): Promise<MemoryListResponse> {
    const userId = getUserId(req);
    const memories = await this.memoryService.listMemories(userId);
    return { memories };
  }

  /** User-scoped edit (re-embeds content). */
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') idParam: string,
    @Body() body: MemoryPatchBody,
  ): Promise<{ memory: { id: number; content: string; createdAt: string } }> {
    const userId = getUserId(req);
    const id = Number(idParam);
    if (!Number.isFinite(id) || id <= 0) {
      throw new BadRequestException('Invalid memory id');
    }

    const content = typeof body?.content === 'string' ? body.content : '';
    if (!content.trim()) {
      throw new BadRequestException('content must not be empty');
    }

    try {
      const memory = await this.memoryService.updateMemory(
        userId,
        id,
        content,
      );
      if (!memory) {
        throw new NotFoundException('Memory not found');
      }
      return { memory };
    } catch (err: unknown) {
      if (err instanceof NotFoundException || err instanceof BadRequestException) {
        throw err;
      }
      const message = err instanceof Error ? err.message : 'Update failed';
      if (message.includes('content must not be empty')) {
        throw new BadRequestException(message);
      }
      throw err;
    }
  }

  /** User-scoped delete. */
  @Delete(':id')
  async remove(
    @Req() req: Request,
    @Param('id') idParam: string,
  ): Promise<{ ok: true }> {
    const userId = getUserId(req);
    const id = Number(idParam);
    if (!Number.isFinite(id) || id <= 0) {
      throw new BadRequestException('Invalid memory id');
    }

    const deleted = await this.memoryService.deleteMemory(userId, id);
    if (!deleted) {
      throw new NotFoundException('Memory not found');
    }
    return { ok: true };
  }

  /** Writes a memory for the signed-in user. A `userId` in the body is ignored. */
  @Post('write')
  async write(
    @Req() req: Request,
    @Body() body: MemoryWriteRequest,
  ): Promise<MemoryWriteResponse> {
    const id = await this.memoryService.writeMemory({
      userId: getUserId(req),
      content: body.content,
    });
    return { id };
  }

  /** Searches the signed-in user's memories. A `userId` in the body is ignored. */
  @Post('search')
  async search(
    @Req() req: Request,
    @Body() body: MemorySearchRequest,
  ): Promise<MemorySearchResponse> {
    const topK = body.topK ?? 5;

    const results = await this.memoryService.searchMemories({
      userId: getUserId(req),
      query: body.query,
      topK,
    });

    return { results };
  }
}
