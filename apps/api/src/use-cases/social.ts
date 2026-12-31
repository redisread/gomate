import type {
  AskHostInput,
  ConversationListInput,
  MessagesListInput,
  NoticeListInput,
  PatchMeInput,
  ReadConversationInput,
  ReportMessageInput,
  SendMessageInput,
} from "@gomate/api-contract";
import { createAuth } from "../auth";
import type { SessionUser } from "../auth";
import type { Env } from "../env";
import { ApiError } from "../http/problem";
import { consumeThrottle } from "../throttle";
import { createBlock, listBlocks, removeBlock, reportMessage } from "../modules/blocks-reports";
import { generatedAvatarPath, deleteAvatarMediaPath } from "../modules/avatar-media";
import { getUnread, meDto, patchMe, setAvatarImage } from "../modules/identity";
import {
  askHost,
  getConversation,
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
  updateAnnouncement,
} from "../modules/messaging";
import { getNotice, listNotices, markAllNoticesRead, markNoticeRead } from "../modules/notices";
import { THROTTLE_POLICIES } from "../throttle";
import type { MailAdapter } from "../mail";

export const socialMePatch = async (env: Env, user: SessionUser, input: PatchMeInput) =>
  meDto(await patchMe(env, user, input));

export const socialMeDeleteAvatar = async (env: Env, user: SessionUser) => {
  if (user.image !== null) {
    await setAvatarImage(env, user.id, null);
    await deleteAvatarMediaPath(env, user.image);
  }
  return meDto({ ...user, image: null });
};

export const socialMeSaveGeneratedAvatar = async (env: Env, user: SessionUser, seed: string) => {
  const throttle = await consumeThrottle(env, THROTTLE_POLICIES.avatarGenerate, { user: user.id });
  if (!throttle.allowed) {
    throw new ApiError("rate_limited", {
      headers: { "Retry-After": String(throttle.retryAfterSeconds) },
    });
  }
  const path = generatedAvatarPath(seed);
  await setAvatarImage(env, user.id, path);
  if (user.image !== null && user.image !== path) await deleteAvatarMediaPath(env, user.image);
  return meDto({ ...user, image: path });
};

export const socialMeSendVerification = async (
  env: Env,
  user: SessionUser,
  ip: string,
  mailAdapter?: MailAdapter | null,
): Promise<null> => {
  const throttle = await consumeThrottle(env, THROTTLE_POLICIES.authSendVerification, {
    ip,
    email: user.email,
  });
  if (!throttle.allowed) {
    throw new ApiError("rate_limited", {
      headers: { "Retry-After": String(throttle.retryAfterSeconds) },
    });
  }
  if (user.emailVerified) {
    throw new ApiError("validation_failed", {
      errors: [{ path: "body", code: "EMAIL_ALREADY_VERIFIED" }],
    });
  }
  const auth = createAuth(env, mailAdapter);
  await auth.api.sendVerificationEmail({ body: { email: user.email } });
  return null;
};

export const socialMeUnread = (env: Env, userId: string) => getUnread(env, userId);
export const socialMeListBlocks = (env: Env, userId: string) => listBlocks(env, userId);

export const socialMeBlockUser = async (
  env: Env,
  userId: string,
  target: string,
): Promise<null> => {
  await createBlock(env, userId, target);
  return null;
};

export const socialMeUnblockUser = async (
  env: Env,
  userId: string,
  target: string,
): Promise<null> => {
  await removeBlock(env, userId, target);
  return null;
};

export const socialConversationsList = (env: Env, userId: string, input: ConversationListInput) =>
  listConversations(env, userId, input);

export const socialConversationGet = (env: Env, userId: string, id: string) =>
  getConversation(env, userId, id);

export const socialConversationAnnouncement = (
  env: Env,
  userId: string,
  id: string,
  body: string | null,
) => updateAnnouncement(env, userId, id, { body });

export const socialConversationRead = (
  env: Env,
  userId: string,
  id: string,
  input: ReadConversationInput,
) =>
  markConversationRead(env, userId, id, {
    last_read_message_id: input.lastReadMessageId,
    join_no: input.joinNo,
  });

export const socialMessagesList = (
  env: Env,
  userId: string,
  id: string,
  input: MessagesListInput,
) =>
  listMessages(env, userId, id, {
    limit: input.limit,
    before: input.before ?? undefined,
    after: input.after ?? undefined,
  });

export const socialMessageSend = async (
  env: Env,
  userId: string,
  id: string,
  input: SendMessageInput,
) => {
  const result = await sendMessage(env, userId, id, {
    op_key: input.opKey,
    body: input.body,
    context_activity_id: input.contextActivityId,
  });
  return { message: result.message, replayed: result.status === 200 };
};

export const socialAskHost = async (
  env: Env,
  userId: string,
  activityId: string,
  input: AskHostInput,
) => {
  const result = await askHost(env, userId, activityId, {
    op_key: input.opKey,
    body: input.body,
  });
  return { conversation_id: result.conversation_id, message: result.message };
};

export const socialMessageReport = (
  env: Env,
  userId: string,
  messageId: string,
  input: ReportMessageInput,
) =>
  reportMessage(env, userId, messageId, {
    message_reason: input.messageReason,
    note: input.note,
  }).then((result) => result.report);

export const socialNoticesList = (env: Env, userId: string, input: NoticeListInput) =>
  listNotices(env, userId, {
    limit: input.limit,
    cursor: input.cursor,
  });

export const socialNoticeGet = (env: Env, userId: string, id: string) => getNotice(env, userId, id);

export const socialNoticeRead = (env: Env, userId: string, id: string) =>
  markNoticeRead(env, userId, id);

export const socialNoticesReadAll = (env: Env, userId: string) => markAllNoticesRead(env, userId);
