// «الطالب الذكي» — every kind of job and the code that runs it.

import { extractHandler } from "./extract";
import { islamicHandler } from "./islamic";
import type { Handler } from "./jobs";
import { finalHandler, planHandler, reviseHandler, styleHandler, trialHandler } from "./outputs";
import { mediaHandler } from "./media";
import { picturesHandler } from "./pictures";
import { poemsHandler, tafsirHandler } from "./sermon";
import { researchHandler } from "./research";
import { understandHandler } from "./understand";
import { talkFileHandler, talkFindHandler, talkQuizHandler, talkReadHandler, talkVideoHandler } from "./talk";

export const HANDLERS: Record<string, Handler> = {
  extract: extractHandler,
  understand: understandHandler,
  research: researchHandler,
  islamic: islamicHandler,
  plan: planHandler,
  trial: trialHandler,
  final: finalHandler,
  revise: reviseHandler,
  style: styleHandler,
  pictures: picturesHandler,
  media: mediaHandler,
  tafsir: tafsirHandler,
  poems: poemsHandler,
  talk_read: talkReadHandler,
  talk_find: talkFindHandler,
  talk_quiz: talkQuizHandler,
  talk_file: talkFileHandler,
  talk_video: talkVideoHandler,
};
