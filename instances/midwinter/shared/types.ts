export type ExperienceStatus = "draft" | "active" | "archived";
export type ArtKind = "none" | "magic_square" | "asset";

export interface PrinterProfile {
  id: string;
  name: string;
  paperMm: number;
  /** Actual printable dots. Not derived from paper width. */
  dotsWidth: number;
  /** Text columns at normal size. */
  cols: number;
  imageMaxHeight: number;
  feedLines: number;
  cutSupported: boolean;
  dotsPerMm: number;
}

export interface Role {
  id: string;
  experienceId: string;
  name: string;
  description: string;
  mission: string;
  instruction: string;
  enabled: boolean;
  position: number;
  artKind: ArtKind;
  assetId: string | null;
  drawHeightMm: number;
  stampArea: boolean;
  fieldLabel: string;
  /** Group sizes this role is dealt to (inclusive). */
  minGroup: number;
  maxGroup: number;
}

export interface SequenceStep {
  at: string;
  text: string;
}

export interface Experience {
  id: string;
  name: string;
  heading: string;
  description: string;
  icon: string;
  status: ExperienceStatus;
  displayOrder: number;
  durationSeconds: number;
  minParticipants: number;
  maxParticipants: number;
  setup: string;
  props: string;
  music: string;
  opening: string;
  closing: string;
  sequence: SequenceStep[];
  notes: string;
  /** Scene light color '#rrggbb' ('' = leave the lights alone) and brightness 1-100. */
  lightColor: string;
  lightBrightness: number;
  revision: number;
  roles: Role[];
  createdAt: number;
  updatedAt: number;
}

export interface AssetInfo {
  id: string;
  name: string;
  source: string;
  attribution: string;
  licenseNote: string;
  original: boolean;
  latestVersionId: string | null;
  latestVersion: number | null;
  mime: string | null;
}

// ---- Canonical receipt render document (layout version 1) ----------------
// Text is wrapped at build time, so browser preview and Pi printer show
// identical line breaks. Images are rasterised to the profile's dot width.

export const LAYOUT_VERSION = 1;

export type Block =
  | { t: "lines"; lines: string[]; size: 1 | 2; bold?: boolean; align: "left" | "center" }
  /** Lines containing glyphs a thermal font cannot print; rendered as raster. */
  | { t: "rtext"; lines: string[]; size: 1 | 2; bold?: boolean; align: "left" | "center" }
  | {
      t: "image";
      assetVersionId: string;
      mime: string;
      widthDots: number;
      maxHeightDots: number;
      mode: "threshold" | "dither";
      threshold: number;
    }
  | { t: "box"; heightDots: number; label?: string }
  | { t: "feed"; lines: number }
  | { t: "cut"; supported: boolean };

export interface ReceiptDoc {
  layoutVersion: number;
  profile: PrinterProfile;
  blocks: Block[];
}

export type JobState =
  | "queued"
  | "claimed"
  | "sending"
  | "sent"
  | "confirmed"
  | "failed"
  | "uncertain"
  | "cancelled";

export interface Job {
  id: string;
  receiptId: string;
  sessionId: string | null;
  printerId: string;
  sequence: number;
  kind: "original" | "reprint" | "test";
  state: JobState;
  resolution: string | null;
  attempts: number;
  mock: boolean;
  error: string | null;
  createdAt: number;
  claimedAt: number | null;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface ReceiptView {
  id: string;
  sessionId: string | null;
  position: number;
  total: number;
  roleId: string | null;
  roleName: string;
  heading: string;
  contentHash: string;
  layoutVersion: number;
  assetVersionId: string | null;
  doc: ReceiptDoc;
  jobs: Job[];
}

export interface SessionView {
  id: string;
  number: number;
  experienceId: string;
  experienceName: string;
  heading: string;
  participantCount: number;
  printerId: string;
  durationSeconds: number;
  timerState: "idle" | "running" | "paused" | "finished";
  timerStartedAt: number | null;
  timerElapsedMs: number;
  finishedAt: number | null;
  createdAt: number;
  guide: HostGuide;
  receipts: ReceiptView[];
  serverNow: number;
}

export interface HostGuide {
  setup: string;
  props: string;
  music: string;
  opening: string;
  closing: string;
  sequence: SequenceStep[];
  notes: string;
}

export interface PrinterStatus {
  printerId: string;
  name: string;
  mode: "mock" | "hardware";
  profile: PrinterProfile;
  agentOnline: boolean;
  lastSeenAt: number | null;
  /** Physical printer readiness as reported by the agent. */
  printerState: "ready" | "no_paper" | "offline" | "error" | "unknown" | "mock";
  printerDetail: string | null;
  adapter: string | null;
  agentVersion: string | null;
  queueDepth: number;
  uncertainCount: number;
  /** Instant-push tunnel to the Pi. reachable is null when not checked. */
  /** Projection mapping (projmap) on the Pi, as last reported. ready = server up and a display page open; no_display = server up, nothing on the projector; down = not answering; none = check disabled; unknown = Pi offline. */
  projector: { state: "ready" | "no_display" | "down" | "none" | "unknown"; displays: number; controllers: number; detail: string | null };
  tunnel: { configured: boolean; reachable: boolean | null; ms: number | null; detail: string | null };
  serverNow: number;
}
