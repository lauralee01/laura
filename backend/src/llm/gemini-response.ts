export type GeminiGenerateResponse = {
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          data?: string;
        };
      }>;
    };
  }>;
};

export function extractGeminiText(response: GeminiGenerateResponse): string {
  return (
    response.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('') ?? ''
  );
}

export function parseGeminiReply(
  jsonUnknown: unknown,
  model: string,
  maxOutputTokens: number,
): string {
  if (typeof jsonUnknown !== 'object' || jsonUnknown === null) {
    throw new Error('Gemini API returned an unexpected response shape');
  }

  const json = jsonUnknown as GeminiGenerateResponse;
  const candidate = json.candidates?.[0];
  const reply = extractGeminiText(json).trim();
  const finishReason = candidate?.finishReason;

  if (reply) {
    if (finishReason === 'MAX_TOKENS') {
      console.warn('[gemini] Reply truncated by MAX_TOKENS', {
        model,
        maxOutputTokens,
        replyLength: reply.length,
      });
    }
    return reply;
  }

  const blockReason = json.promptFeedback?.blockReason;

  if (finishReason === 'UNEXPECTED_TOOL_CALL') {
    return 'I realize I need a tool to answer that, but I don’t have access to the internet or real-time data like the weather. How else can I help?';
  }

  console.error(
    'Gemini API empty reply or block. Response:',
    JSON.stringify(json, null, 2),
  );

  if (blockReason || finishReason) {
    return 'I couldn’t produce a reply just now. Try rephrasing your message or sending a shorter version.';
  }

  return 'I didn’t get any text back from the model. Please try again in a moment.';
}
