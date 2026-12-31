/** Shared DTO aliases now owned by the tRPC contract. */
import type {
  ActivityDetail,
  ActivityMember,
  ActivityPublic,
  ActivityViewer,
  Appearance,
  AskHostResult,
  City,
  Conversation,
  LocationPublic,
  Me,
  Message,
  Notice,
  NoticeActivity,
  NoticeReadAllResult,
  NoticeReadResult,
  ReadState,
  RemoveMemberResult,
  Tag,
  Unread,
} from "@gomate/api-contract";

export type {
  ActivityDetail,
  ActivityMember,
  ActivityPublic,
  ActivityViewer,
  Appearance,
  AskHostResult,
  City,
  Conversation,
  LocationPublic,
  Me,
  Message,
  Notice,
  NoticeActivity,
  NoticeReadAllResult,
  NoticeReadResult,
  ReadState,
  RemoveMemberResult,
  Tag,
  Unread,
};

export type ActivityHost = ActivityPublic["host"];
export type ActivityPrimaryLocation = ActivityPublic["primary_location"];
export type ActivityMembership = NonNullable<NonNullable<ActivityViewer>["membership"]>;
export type Gender = NonNullable<Me["gender"]>;
export type UserSummary = NonNullable<Conversation["peer"]>;
export type ConversationActivitySummary = NonNullable<Conversation["activity"]>;
export type ConversationAnnouncement = NonNullable<Conversation["announcement"]>;
export type ConversationMembership = NonNullable<Conversation["membership"]>;
export type ConversationLastMessage = NonNullable<Conversation["last_message"]>;
export type MessageKind = Message["kind"];
export type NoticeKind = Notice["kind"];

export interface Paged<T> {
  items: T[];
  next_cursor: string | null;
}

export type NoticePage = Paged<Notice> & { unread_count: number };
export type CityList = { items: City[] };
export type TagList = { items: Tag[] };
export type ActivityList = Paged<ActivityPublic>;
export type ActivityMemberList = { items: ActivityMember[] };
export type LocationList = Paged<LocationPublic>;
export type MyActivityList = Paged<ActivityDetail>;
export type ConversationList = Paged<Conversation> & { synced_at: string };
export type MessageList = Paged<Message>;
