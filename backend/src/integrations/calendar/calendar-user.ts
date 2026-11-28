import { BadRequestException } from '@nestjs/common';

/** Ensures a non-empty trimmed user id for calendar tools (bound to OAuth tokens). */
export function requireCalendarUserId(
  userId: string | undefined,
  message: string,
): string {
  const uid = userId?.trim();
  if (!uid) {
    throw new BadRequestException(message);
  }
  return uid;
}
