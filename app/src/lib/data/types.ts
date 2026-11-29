// Normalized source records. Timestamps are IST wall-clock strings "YYYY-MM-DDTHH:MM:SS+05:30".

export type Ts = string;

export interface EventInfo {
  event_name: string;
  history_start: Ts;
  history_end: Ts;
  event_starts_at: Ts;
  event_ends_at: Ts;
  timezone: string;
  currency: string;
}

export interface Target {
  effective_at: Ts;
  qualified_brands_goal: number;
  confirmed_partnerships_goal: number;
  target_version: string;
}

export interface Brand {
  brand_id: string;
  brand_name: string;
  industry: string;
  owner_id: string;
  owner_name: string;
  created_at: Ts;
}

export interface Contact {
  contact_id: string;
  contact_name: string;
  job_title: string;
  brand_id: string;
  brand_name: string;
  created_at: Ts;
}

export interface Campaign {
  sponsor_campaign_id: string;
  campaign_name: string;
  channel: string;
  objective: string;
  audience: string;
  owner_id: string;
  owner_name: string;
  planned_start_at: Ts;
  planned_end_at: Ts;
  created_at: Ts;
}

export const EVENT_TYPES = [
  "outreach_sent", "delivered", "replied", "meeting_booked", "meeting_held",
  "introduction_received", "web_inbound", "opt_out",
] as const;

export interface Interaction {
  interaction_id: string;
  attempt_id: string;
  origin_interaction_id: string | null;
  brand_id: string;
  brand_name: string;
  contact_id: string;
  contact_name: string;
  sponsor_campaign_id: string;
  campaign_name: string;
  channel: string;
  event_type: string;
  outcome: string;
  summary: string;
  occurred_at: Ts;
  owner_id: string;
}

export const QUAL_STATUSES = ["unreviewed", "engaged", "qualified", "unqualified", "dormant"] as const;

export interface Qualification {
  history_id: string;
  brand_id: string;
  brand_name: string;
  qualification_status: string;
  reason: string;
  source_campaign_name: string;
  sponsor_campaign_id: string;
  effective_at: Ts;
}

export interface Opportunity {
  opportunity_id: string;
  opportunity_name: string;
  brand_id: string;
  brand_name: string;
  primary_contact_id: string;
  primary_contact_name: string;
  sponsor_campaign_id: string;
  originating_campaign_name: string;
  support_type: string; // "cash" | "in_kind"
  created_at: Ts;
}

// Ordered pipeline stages; lost / withdrawn are terminal exits.
export const OPEN_STAGES = ["prospecting", "contacted", "proposal_sent", "negotiating"] as const;
export const STAGE_ORDER = [...OPEN_STAGES, "partner_confirmed"] as const;
export const EXIT_STAGES = ["lost", "withdrawn"] as const;

export interface OpportunityVersion {
  history_id: string;
  opportunity_id: string;
  opportunity_name: string;
  brand_id: string;
  brand_name: string;
  stage: string;
  proposed_value_inr: number;
  confirmed_value_inr: number;
  owner_id: string;
  owner_name: string;
  effective_at: Ts;
}

export interface Activation {
  activation_id: string;
  brand_id: string;
  brand_name: string;
  opportunity_id: string;
  opportunity_name: string;
  attendee_campaign_id: string;
  attendee_campaign_name: string;
  activation_note: string;
  linked_at: Ts;
}

export interface Dataset {
  event: EventInfo;
  targets: Target[];
  brands: Brand[];
  contacts: Contact[];
  campaigns: Campaign[];
  interactions: Interaction[];
  qualifications: Qualification[];
  opportunities: Opportunity[];
  opportunityHistory: OpportunityVersion[];
  activations: Activation[];
}

export type IssueLevel = "error" | "warning" | "info";
export interface QualityIssue {
  level: IssueLevel;
  table: string;
  code: string;
  message: string;
  ids?: string[];
}

export interface QualityReport {
  rowsRead: Record<string, number>;
  rowsKept: Record<string, number>;
  duplicatesRemoved: Record<string, number>;
  issues: QualityIssue[];
}
