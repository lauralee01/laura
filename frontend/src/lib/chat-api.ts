// Public chat API. Keep callers independent of the internal module layout.
export {
  fetchAccountabilityNudge,
  type AccountabilityNudgeSuggestion,
} from './chat/accountability';
export {
  createConversation,
  deleteConversation,
  fetchConversations,
  renameConversation,
  type ConversationSummary,
} from './chat/conversations';
export {
  fetchChatHistory,
  sendChatMessage,
  type ChatApiResponse,
  type ChatHistoryResponse,
} from './chat/messages';
export { sendChatMessageStream } from './chat/stream';
