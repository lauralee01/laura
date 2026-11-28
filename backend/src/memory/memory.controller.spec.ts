import type { Request } from 'express';
import type { AuthedRequest } from '../auth/auth.types';
import { MemoryController } from './memory.controller';
import type { MemoryService } from './memory.service';

/** A signed-in user (u1) who sends another user's id in the body. */
function signedInAs(userId: string): Request {
  return {
    authUser: { id: userId, email: `${userId}@b.co` },
  } as AuthedRequest as Request;
}

describe('MemoryController ownership', () => {
  let memory: {
    writeMemory: jest.Mock;
    searchMemories: jest.Mock;
  };
  let controller: MemoryController;

  beforeEach(() => {
    memory = {
      writeMemory: jest.fn().mockResolvedValue(7),
      searchMemories: jest.fn().mockResolvedValue([]),
    };
    controller = new MemoryController(memory as unknown as MemoryService);
  });

  it('write stores the memory under the signed-in user, not the body userId', async () => {
    const res = await controller.write(signedInAs('u1'), {
      userId: 'someone-else',
      content: 'likes tea',
    } as { content: string });

    expect(res).toEqual({ id: 7 });
    expect(memory.writeMemory).toHaveBeenCalledWith({
      userId: 'u1',
      content: 'likes tea',
    });
  });

  it("search only looks in the signed-in user's memories", async () => {
    await controller.search(signedInAs('u1'), {
      userId: 'someone-else',
      query: 'tea',
      topK: 3,
    } as { query: string; topK?: number });

    expect(memory.searchMemories).toHaveBeenCalledWith({
      userId: 'u1',
      query: 'tea',
      topK: 3,
    });
  });
});
