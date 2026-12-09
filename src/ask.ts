import { z } from "zod";
import { readConfig } from "./config";
import { captureRegion } from "./desktop";
import { appendHistory, formatHistory, readHistory } from "./history";
import { modelByAlias } from "./models";
import { infer, openOpenAIConversation, type AssistantTurn } from "./provider";
import { runQtDialog } from "./qt-dialog";
import { ASK_SYSTEM_PROMPT, ASK_WEB_SEARCH_GUIDANCE } from "./schema";
import { recordUsage } from "./usage";
import askWindow from "./ask.py" with { type: "text" };

const submission = z.object({ question: z.string().trim().min(1) });

export async function askLuna(initialQuestion: string | undefined, alias: string | undefined): Promise<void> {
  const config = await readConfig();
  const model = modelByAlias(alias ?? config.model);
  const region = await captureRegion();
  if (!region) return;

  const webSearch = config.askWebSearch && Boolean(model.webSearch);
  const otherSessions = formatHistory(await readHistory());
  const turns: AssistantTurn[] = [];
  let conversation: Awaited<ReturnType<typeof openOpenAIConversation>> | undefined;
  let sentRegion = false;
  let writes = Promise.resolve();

  try {
    await runQtDialog("Ask Luna", askWindow, {
      initialQuestion, webSearch, copyResponse: config.askCopyResponse,
    }, async (message, signal) => {
      const { question } = submission.parse(message);
      if (model.responsesApi) {
        conversation ??= await openOpenAIConversation(model, fetch, webSearch, signal);
        signal.throwIfAborted();
      }
      const answer = await infer(model, sentRegion ? null : region, "image/png", fetch, {
        settings: config.models[model.alias],
        systemPrompt: webSearch ? `${ASK_SYSTEM_PROMPT}\n\n${ASK_WEB_SEARCH_GUIDANCE}` : ASK_SYSTEM_PROMPT,
        userText: sentRegion ? question
          : `Current question:\n${question}\n\nPotentially unrelated responses from other sessions:\n${otherSessions}`,
        turns: conversation ? undefined : turns,
        conversation,
        webSearch,
        signal,
      });
      sentRegion = Boolean(conversation);
      if (signal.aborted) return {};

      const content = answer.result.content;
      if (!conversation && content) {
        turns.push({ question, answer: content });
        if (turns.length > 5) turns.shift();
      }
      writes = writes.then(async () => {
        await Promise.all([
          recordUsage(model, answer).catch(() => console.error("Could not save Ask Luna usage.")),
          content ? appendHistory(content).catch(() => console.error("Could not save Ask Luna history.")) : undefined,
        ]);
      });

      return { answer: content, citations: answer.citations };
    });
  } finally {
    await Promise.all([
      writes,
      conversation?.close().catch(() => console.error(`Could not delete OpenAI conversation ${conversation?.id} and its items.`)),
    ]);
  }
}
