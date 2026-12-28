// Data shapes shared by the server, the browser store and (later) a native app.
import type { MahdiTheme, MilestonePeriod, ProjectColor } from "@config/mahdi";
import type { BookUnit, DayMark, DayStart, ISODate, ReadingGoals, ReadingSession, Version } from "./engine";
import type { GroupPlan } from "./groups/program";

export interface Shrine {
  id: string;
  name: string;
  place: string;
  /** null = no picture yet (shown as «قريبًا»). */
  imageUrl: string | null;
  imageAlt: string;
  /** CSS object-position, the picture's focal point. */
  imagePosition: string;
  imageCredit: string;
  isArtwork: boolean;
  active: boolean;
}

export interface Profile {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  shrineId: string;
  theme: MahdiTheme;
  themeVariant: string;
  timeZone: string;
  /** 0 = Sunday … 6 = Saturday */
  weekStart: number;
  showHijri: boolean;
  hijriOffset: number;
  frame: string;
  viewMode: "list" | "compact";
  /** the home cards the person arranged, in order (null = the standard home), and the habits chosen for «نرجستي وبيتي» (growth-pick.ts) */
  homeWidgets: string[] | null;
  /** where the drawn shrine shows: «auto» (as the design does), backdrop, banner, horizon, photo or off */
  shrinePlace: string;
  /** «بداية يومي»: when the person's day starts (Fajr in their area by default; migration 0128). May be missing in a copy saved before it. */
  dayStart?: DayStart;
}

export interface Project {
  id: string;
  name: string;
  icon: string;
  color: ProjectColor;
  sortOrder: number;
  archivedAt: string | null;
  /** «مشروع» or «هدف استراتيجي» (migration 0086; older rows are projects) */
  kind?: "project" | "goal";
  /** a strategic goal's plan (only when kind is "goal") */
  goal?: GoalPlan | null;
}

/** An obstacle between the person and their strategic goal; each one is meant to become a milestone. */
export interface GoalObstacle {
  id: string;
  text: string;
}

/**
 * A strategic goal: long-term and not counted. It is written as one statement with its purpose («لماذا»), how success
 * will look, and a horizon; then the obstacles in the way (mental contrasting, WOOP) become counted milestones.
 */
export interface GoalPlan {
  statement: string;
  why: string;
  vision: string;
  /** by when (null = open) */
  horizon: ISODate | null;
  obstacles: GoalObstacle[];
  /** habits under each milestone, or general habits for the whole goal */
  habitScope: "milestone" | "general";
  /** the last periodic review (a date) */
  reviewedAt: ISODate | null;
}

/** «هدف مرحلي»: a counted target per period (week … two months), a road to the strategic goal. */
export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  /** the obstacle it removes, and the if-then plan («إذا … فإني …») */
  obstacle: string;
  plan: string;
  target: number;
  unit: string;
  period: MilestonePeriod;
  startsOn: ISODate;
  doneAt: string | null;
  sortOrder: number;
}

export interface Habit {
  id: string;
  projectId: string;
  name: string;
  icon: string;
  category: string;
  notes: string;
  /** 'HH:MM' or null */
  reminderTime: string | null;
  sortOrder: number;
  /** Oldest first. */
  versions: Version[];
  /** under a milestone of its strategic goal (null = general) */
  milestoneId?: string | null;
  /** a HABIT_COLORS key (null = the project's colour) */
  color?: string | null;
  /** «خانة الطوارئ» (migration 0098): the smaller goal accepted on an emergency day; null = the habit has no emergency */
  emergencyTarget?: number | null;
}

export type PhraseContext = "home" | "day_complete" | "weekly" | "monthly" | "comeback" | "milestone" | "notification";

/** An original motivational line written for the app (not attributed to anyone). */
export interface Phrase {
  id: string;
  text: string;
  contexts: PhraseContext[];
}

/** Everything the app needs on the device. */
export interface Snapshot {
  profile: Profile;
  shrines: Shrine[];
  phrases: Phrase[];
  rewards: UnlockedReward[];
  privacy: Privacy;
  challenges: ChallengeData;
  notifications: NotificationSettings;
  reading: ReadingData;
  /** The site-wide @username, or null until chosen. */
  username: string | null;
  projects: Project[];
  habits: Habit[];
  /** strategic goals' milestones, and what was done towards each (milestoneId → date → value); empty before SQL 0086 */
  milestones?: Milestone[];
  milestoneLogs?: Record<string, Record<ISODate, number>>;
  /** «خانة الطوارئ»: habitId → the days the person chose «اليوم طوارئ» for it (from `logsFrom` on); empty before SQL 0098 */
  emergencyDays?: Record<string, ISODate[]>;
  /** «أيام العذر والقضاء»: the days marked as excused, paused or made up (from `logsFrom` on); null before SQL 0131 (kept on the device) */
  dayMarks?: DayMark[] | null;
  /** habitId → date → value. Only days from `logsFrom` on. */
  logs: Record<string, Record<ISODate, number>>;
  logsFrom: ISODate;
  /** The user's "today" when the snapshot was made. */
  today: ISODate;
  /** «مهام اليوم»: today's tasks; `tasksReady` is false until SQL 0036 runs. */
  tasks: DayTask[];
  tasksReady: boolean;
  /** «إخوة الولاية»: the programs of my groups (their projects «gp:<id>» and habits «g:<id>»), logged like my own habits. */
  groupPlan?: GroupPlan | null;
}

/** A task for one day only (not a habit): a checklist item, optionally at a time, optionally filling a habit. */
export interface DayTask {
  id: string;
  date: ISODate;
  title: string;
  /** «HH:MM», or null */
  at: string | null;
  habitId: string | null;
  sortOrder: number;
  doneAt: string | null;
  /** «أولويات اليوم» (the list above the tasks) rather than «مهام اليوم» */
  priority?: boolean;
}

/** One logged value sent to the server ("set this day's total to value"). */
export interface LogOp {
  habitId: string;
  date: ISODate;
  value: number;
  /** When the user made the change (ms since epoch); the newest change wins. */
  ts: number;
}

export interface UnlockedReward {
  milestoneId: string;
  unlockedAt: string;
  seenAt: string | null;
}

/** Everything is private until the user turns it on. */
export interface Privacy {
  community: boolean;
  leaderboard: boolean;
  showAvatar: boolean;
  /** Only accepted followers see my posts and stories. */
  privateAccount: boolean;
  /** Stories on top of the community, or only in their own place. */
  storiesInFeed: boolean;
  /** «رابط حسابي»: my link (and my page) show what I read and my place in «تحدي القراءة» (SQL 0126) */
  shareReading?: boolean;
}

export interface ChallengeSection {
  id: string;
  name: string;
  description: string;
  icon: string;
}

/** A unified challenge, defined by the admin; everyone follows the same definition. */
export interface Challenge {
  id: string;
  sectionId: string;
  title: string;
  description: string;
  rules: string;
  measure: "check" | "count" | "amount";
  target: number;
  unit: string;
  freq: "daily" | "weekly" | "monthly";
  startsOn: string;
  endsOn: string | null;
  leaderboard: boolean;
}

export interface Membership {
  challengeId: string;
  joinedOn: string;
  leftOn: string | null;
  onLeaderboard: boolean;
}

export interface ChallengeData {
  sections: ChallengeSection[];
  list: Challenge[];
  memberships: Membership[];
  /** challengeId → date → value */
  logs: Record<string, Record<string, number>>;
}

export interface NotificationSettings {
  mode: "off" | "daily" | "every_12h" | "every_6h" | "custom";
  times: string[];
  quietStart: string;
  quietEnd: string;
  habitReminders: boolean;
  /** the kinds of «تنبيهات تجيبك للتطبيق» the person switched OFF (migration 0102; every kind is on until then) */
  engage?: Partial<Record<"morning" | "review_day" | "review_week" | "streak" | "comeback" | "months", boolean>>;
}

/** A book of the shared catalogue. */
export interface Book {
  id: string;
  title: string;
  author: string;
  /** Number of pages, or of narrations for a book counted by narrations. */
  pages: number;
  unit: BookUnit;
  description: string;
  coverUrl: string | null;
  addedByMe: boolean;
  /** Hidden by the admin (only its owner still sees it). */
  hidden: boolean;
  /** Size in bytes of the book's PDF for download, or null when it has none. */
  pdfSize: number | null;
}

export type LibraryState = "reading" | "paused" | "finished";

/** A book in my library: at most 3 are 'reading' at a time. */
export interface LibraryEntry {
  book: Book;
  state: LibraryState;
  addedAt: string;
  finishedAt: string | null;
  /** the book's own habit (SQL 0125), filled by its sessions; null = none */
  habitId?: string | null;
  /** pages (or narrations) a day for this book */
  dailyTarget?: number | null;
}

export interface ReadingData {
  library: LibraryEntry[];
  /** All my sessions, oldest first. */
  sessions: ReadingSession[];
  goals: ReadingGoals;
}
