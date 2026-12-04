"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { formatDate as formatDateIST } from "@/lib/time";
import {
  getNextBasic,
  nextIncrementDate,
  iterateAnniversaryDates,
  cloneDateToYear,
  isSameDay,
  getAcpOrdinal,
  getAcpPolicyNote,
  computeAcpMilestones,
  findAcpMilestone,
  getBasicsFromTables,
  findClosestLowerEntry,
  applySixthIncrement,
  applyAcpTransition,
  applySeventhIncrement,
  applySeventhAcpTransition,
  ACP_102030_WINDOW_START,
  ACP_102030_ORDER_DATE_2001,
  MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE,
  ACP_AMENDMENT_ORDER_DATE,
  ACP_AMENDMENT_2013_TRANSITION_MAP,
  getMainTableRevisedCurrentGp,
} from "@/lib/pay-utils";
import { parseInputDate, parseDisplayDate, isoToDisplayDate, dateToIso, formatDateInput, validateDisplayDate } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";

type Commission = "pay1989" | "fifth" | "sixth" | "seventh";

type Pay1989Scale = {
  existingScale?: string;
  range: string;
  revisedScale: string;
  revisedRange: string;
  entries: Array<{
    basicPay: number;
    revisedPay: number;
  }>;
};

type FifthScale = {
  existingScale?: string;
  range: string;
  revisedRange?: string;
  entries: Array<{
    basicPay: number;
    revisedPay: number;
  }>;
};

type SixthScale = {
  existingScale?: string;
  range: string;
  revisedRange: string;
  gradePay?: string;
  entries: Array<{
    basicPay: number;
    revisedPay: number;
    gradePay: number;
    totalPay: number;
  }>;
};

type SeventhFixationData = {
  payScales: Array<{
    gradePayMappings: Array<{
      gradePay: number;
      level: string;
    }>;
  }>;
  payMatrix: Record<string, { steps: number[] }>;
  fitmentFactor: number;
};

type PayState = {
  commission: Commission;
  basic: number;
  gradePay?: number;
  total?: number;
  level?: string;
};

type TimelineEntry = {
  date: string;
  event: string;
  commission: string;
  basic: number;
  gradePay?: number;
  total?: number;
  level?: string;
  noAcpProjection?: TimelineEntry[];
};

type RetrospectiveContext = {
  id: string;
  title: string;
  revisionEffectiveDate: Date;
  orderDate: Date;
  timeline: TimelineEntry[];
};

type CalculationOutput = {
  finalState: PayState;
  timeline: TimelineEntry[];
  transitionDate?: Date;
  transitionText?: string;
  orderContexts?: RetrospectiveContext[];
};

type SixthFixationCandidate = {
  tableNo: string;
  existingScale?: string;
  range: string;
  gradePay: number;
};

type Pay1989RevisedOption = {
  key: string;
  revisedScale: string;
  revisedRange: string;
};

type QualificationOption = {
  id: string;
  label: string;
  entryBasicFloor?: number;
  advanceIncrement?: boolean;
  advanceIncrementEvent?: string;
};

type QualificationConfig = {
  optionRefs?: string[];
  options?: QualificationOption[];
};

type SelectionGradeConfig = {
  nextPostId: string;
  pay1989RevisedScale?: string;
  fifthScaleNo?: string;
  fifthRevisedScaleNo?: string;
};

type PostPayFixation = {
  id: string;
  name: string;
  promotionOnly?: boolean;
  selectionGrade?: SelectionGradeConfig;
  qualificationOptionTemplates?: Record<string, QualificationOption>;
  qualification1989?: QualificationConfig;
  qualificationFifth?: QualificationConfig;
  pay1989?: {
    revisedScale?: string;
    revisedRange?: string;
    qualification1989?: QualificationConfig;
  };
  fifth?: {
    scaleNo?: string;
    qualificationFifth?: QualificationConfig;
  };
  "fifth-1"?: {
    scaleNo?: string;
  };
  sixth?: {
    tableNo?: string;
    gradePay?: number;
  };
  seventh?: {
    level?: string;
  };
  acpSpecialRuleFile?: string;
  acpSpecialRule?: AcpSpecialRule;
};

type AcpSpecialRule = {
  rule: string;
  effectiveDate: string;
  fromGradePay?: number;
  toGradePays?: number[];
  description?: string;
  selectionGrade?: SelectionGradeConfig;
  [key: string]: unknown;
};

type PostPayFixationsFile =
  | PostPayFixation[]
  | {
      qualificationOptionTemplates?: Record<string, QualificationOption>;
      posts: PostPayFixation[];
    }
  | {
      qualificationOptionTemplates?: Record<string, QualificationOption>;
      hierarchy: Record<string, unknown>;
    };

type RetrospectiveTimelineSource =
  | "pay1989-pre-fifth-order"
  | "fifth-pre-acp-order"
  | "fifth-pre-sixth-order-old"
  | "fifth-pre-sixth-order"
  | "legacy-acp-before-amendment"
  | "sixth-pre-seventh-order";

type OrderRuleConfig = {
  fifthRevisedOrder: {
    orderDate: Date;
    effectiveDate: Date;
    eventPrefix: string;
  };
  retrospectiveContexts: Array<{
    id: string;
    title: string;
    revisionEffectiveDate: Date;
    orderDate: Date;
    timelineSource: RetrospectiveTimelineSource;
  }>;
};

const OTHER_POST_ID = "other";
const PRINCIPAL_POST_ID = "state-education-service-principal";
type QualificationMode = "none" | string;

const FIFTH_START = new Date(1996, 8, 1);
const FIFTH_ORDER_DATE = new Date(1998, 1, 17);
const FIFTH_REVISED_ORDER_EFFECTIVE_DATE = new Date(1998, 6, 1);
const SIXTH_START = new Date(2006, 0, 1);
const SIXTH_ORDER_DATE_OLD = new Date(2008, 8, 12);
const SIXTH_RETRO_START = new Date(2006, 8, 1);
const SIXTH_CURRENT_RETRO_END = new Date(2013, 3, 6);
// ACP-related constants moved to src/lib/pay-utils.ts
const SEVENTH_START = new Date(2016, 0, 1);
const SEVENTH_ORDER_DATE = new Date(2017, 9, 30);

// Revised ACP progression mapping from FD order dated 06.04.2013.
// Main table applies this mapping from 01.07.2013.
// On the effective date the sequence is: treat an existing GP as the next GP,
// then derive the ACP target from the revised GP. The chain should be:
// ACP transition maps and helper moved to src/lib/pay-utils.ts

const ORDER_RULES: OrderRuleConfig = {
  fifthRevisedOrder: {
    orderDate: new Date(1998, 7, 7),
    effectiveDate: FIFTH_REVISED_ORDER_EFFECTIVE_DATE,
    eventPrefix: "Pay revised as per order",
  },
  retrospectiveContexts: [
    {
      id: "fifth-retrospective",
      title: "Retro revised fixation (Fifth CPC order)",
      revisionEffectiveDate: FIFTH_START,
      orderDate: FIFTH_ORDER_DATE,
      timelineSource: "pay1989-pre-fifth-order",
    },
    {
      id: "fifth-acp-retrospective",
      title: "Retro Fifth increments (01-07-1998 to 06-07-2001)",
      revisionEffectiveDate: ACP_102030_WINDOW_START,
      orderDate: ACP_102030_ORDER_DATE_2001,
      timelineSource: "fifth-pre-acp-order",
    },
    {
      id: "fifth-to-sixth-old-retrospective",
      title: "Retro Fifth pay fixations (till 12-09-2008)",
      revisionEffectiveDate: FIFTH_START,
      orderDate: SIXTH_ORDER_DATE_OLD,
      timelineSource: "fifth-pre-sixth-order-old",
    },
    {
      id: "sixth-retrospective",
      title: "Retro Sixth fixation (01-09-2006 to 06-04-2013)",
      revisionEffectiveDate: new Date(2006, 8, 1),
      orderDate: ACP_AMENDMENT_ORDER_DATE,
      timelineSource: "legacy-acp-before-amendment",
    },
    {
      id: "seventh-retrospective",
      title: "Retro revised fixation (Seventh CPC order)",
      revisionEffectiveDate: SEVENTH_START,
      orderDate: SEVENTH_ORDER_DATE,
      timelineSource: "sixth-pre-seventh-order",
    },
  ],
};

let pay1989TablesCache: Record<string, Pay1989Scale> | null = null;
let fifthTablesCache: Record<string, FifthScale> | null = null;
let sixthTablesCache: Record<string, SixthScale> | null = null;
let seventhDataCache: SeventhFixationData | null = null;
let postPayFixationsCache: PostPayFixation[] | null = null;

// Use `formatCurrency` from `src/lib/format`.

function extractRangeLabel(rangeText?: string): string {
  if (!rangeText) return "-";
  const nums = rangeText.match(/\d+/g);
  if (!nums || nums.length === 0) return rangeText;
  const start = Number(nums[0]);
  const end = Number(nums[nums.length - 1]);
  return `${start}-${end}`;
}

function formatDate(date: Date): string {
  return formatDateIST(date, { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateInputValue(
  rawValue: string,
  previousValue: string,
  inputRef: React.RefObject<HTMLInputElement | null>,
  setValue: (value: string) => void
): string {
  const cursorPosition = inputRef.current?.selectionStart ?? rawValue.length;
  const formatted = formatDateInput(rawValue, previousValue);
  setValue(formatted);

  setTimeout(() => {
    if (!inputRef.current) return;
    const diff = formatted.length - rawValue.length;
    const nextCursor = Math.max(0, Math.min(cursorPosition + diff, formatted.length));
    inputRef.current.setSelectionRange(nextCursor, nextCursor);
  }, 0);

  return formatted;
}



// Use `nextIncrementDate` from `src/lib/pay-utils` to avoid duplicated logic.


const JULY_1_ANCHOR = new Date(2000, 6, 1);
function getJulyIncrementEligibilityDate(entryDate: Date): Date {
  // First Sixth/Seventh increment: use 1 July when at least six months are complete;
  // otherwise defer to 1 July of the following year.
  const firstJuly = new Date(entryDate.getFullYear(), 6, 1);
  const monthsBeforeFirstJuly =
    (firstJuly.getFullYear() - entryDate.getFullYear()) * 12 +
    (firstJuly.getMonth() - entryDate.getMonth()) -
    (firstJuly.getDate() < entryDate.getDate() ? 1 : 0);

  if (monthsBeforeFirstJuly >= 6) {
    return firstJuly;
  }

  return new Date(entryDate.getFullYear() + 1, 6, 1);
}

function resolveStartingCommission(joiningDate: Date): Commission {
  // Commission is selected solely from the four historical joining-date boundaries.
  if (joiningDate < FIFTH_START) return "pay1989";
  if (joiningDate < SIXTH_START) return "fifth";
  if (joiningDate < SEVENTH_START) return "sixth";
  return "seventh";
}

function getMappedPostInputs(
  post: PostPayFixation | null,
  joiningDate: string,
  pay1989Tables: Record<string, Pay1989Scale>,
  fifthTables: Record<string, FifthScale>,
  seventhData: SeventhFixationData | null
): Partial<{
  pay1989RevisedKey: string;
  fifthScaleNo: string;
  sixthGradePay: string;
  seventhLevel: string;
  seventhBasic: string;
}> {
  const date = parseInputDate(joiningDate);
  if (!post || !date) return {};

  const commission = resolveStartingCommission(date);
  if (commission === "pay1989") {
    const options = Object.values(pay1989Tables)
      .map((table) => ({
        key: `${table.revisedScale}||${table.revisedRange}`,
        revisedScale: String(table.revisedScale),
        revisedRange: table.revisedRange,
      }))
      .filter((option, index, all) => all.findIndex((item) => item.key === option.key) === index)
      .sort((a, b) => a.revisedScale.localeCompare(b.revisedScale, undefined, { numeric: true, sensitivity: "base" }) ||
        a.revisedRange.localeCompare(b.revisedRange, undefined, { numeric: true, sensitivity: "base" }));
    const revisedScale = post.pay1989?.revisedScale;
    const revisedRange = post.pay1989?.revisedRange;
    if (revisedScale && revisedRange) {
      const exact = `${revisedScale}||${revisedRange}`;
      if (options.some((option) => option.key === exact)) return { pay1989RevisedKey: exact };
    }
    if (revisedScale) {
      const match = options.find((option) => option.revisedScale === revisedScale);
      if (match) return { pay1989RevisedKey: match.key };
    }
  }

  if (commission === "fifth") {
    const mappedScale =
      date >= FIFTH_REVISED_ORDER_EFFECTIVE_DATE && post["fifth-1"]?.scaleNo
        ? post["fifth-1"].scaleNo
        : post.fifth?.scaleNo;
    if (mappedScale && fifthTables[mappedScale]) return { fifthScaleNo: mappedScale };
  }

  if (commission === "sixth") {
    const mappedGp = post.sixth?.gradePay;
    if (mappedGp && Number.isFinite(mappedGp)) return { sixthGradePay: String(mappedGp) };
  }

  if (commission === "seventh") {
    const mappedLevel = post.seventh?.level;
    const steps = mappedLevel ? seventhData?.payMatrix[mappedLevel]?.steps : undefined;
    if (mappedLevel && steps) {
      return { seventhLevel: mappedLevel, seventhBasic: String(steps[0] ?? "") };
    }
  }

  return {};
}

function getNextCommissionDate(commission: Commission): Date | null {
  if (commission === "pay1989") return FIFTH_START;
  if (commission === "fifth") return SIXTH_START;
  if (commission === "sixth") return SEVENTH_START;
  return null;
}

function getProgressionTerm(eventDate: Date): "Selection Grade" | "ACP" {
  return eventDate < SIXTH_START ? "Selection Grade" : "ACP";
}

function getFirstBasicAtOrAbove(sortedBasics: number[], floorBasic: number): number {
  // Qualification floors and fixation floors select the first valid pay cell at or above floorBasic.
  return sortedBasics.find((v) => v >= floorBasic) ?? sortedBasics[sortedBasics.length - 1] ?? floorBasic;
}

function matchFixationEntry<T extends { basicPay: number }>(
  entries: T[],
  inputBasic: number
): T | null {
  // Cross-commission fixation uses the same lookup as the individual pages.
  return findClosestLowerEntry(entries, inputBasic) ?? entries[0] ?? null;
}

function buildNoAcpProjection(
  commission: "pay1989" | "fifth" | "sixth" | "seventh",
  currentDate: Date,
  basic: number,
  getNextBasicFn: (b: number) => number,
  nextDateFn: (d: Date) => Date,
  options?: { gradePay?: number; level?: string; seventhData?: SeventhFixationData }
): TimelineEntry[] {
  const firstBasic = getNextBasicFn(basic);
  const secondBasic = getNextBasicFn(firstBasic);
  const progressionTerm = getProgressionTerm(currentDate);

  const base = (b: number, date: Date): TimelineEntry => {
    const common: TimelineEntry = {
      date: formatDate(date),
      event:
        commission === "seventh"
          ? `No ${progressionTerm}: annual increment (next cell in level)`
          : commission === "sixth"
            ? `No ${progressionTerm}: annual increment (3%)`
            : `No ${progressionTerm}: annual increment`,
      commission: commission === "pay1989" ? "1989" : commission.toUpperCase(),
      basic: b,
    };

    if (commission === "sixth" && options?.gradePay !== undefined) {
      const gp = options.gradePay;
      return { ...common, gradePay: gp, total: b + gp };
    }
    if (commission === "seventh" && options?.level) {
      return { ...common, level: options.level, total: b };
    }
    return common;
  };

  return [
    base(firstBasic, currentDate),
    base(secondBasic, nextDateFn(currentDate)),
  ];
}

function applySixthPromotion(
  state: PayState,
  eventDate: Date,
  gp: number,
  sixthGradePaySteps: number[],
  acpMilestones: Array<{ years: number; date: Date }>,
  usedAcpYears: Set<number>,
  timeline: TimelineEntry[],
  annualIncDate: Date,
  firstDone: boolean,
  annualIncrementApplied = false
): { state: PayState; firstDone: boolean } {
  // Promotion keeps the basic pay after any same-day annual increment and moves to the next GP.
  const nextGp = sixthGradePaySteps.find((step) => step > gp) ?? gp;
  const promotionBasic = annualIncrementApplied ? state.basic : applySixthIncrement(state.basic, gp);
  const newState: PayState = {
    ...state,
    basic: promotionBasic,
    gradePay: nextGp,
    total: promotionBasic + nextGp,
  };

  timeline.push({
    date: formatDate(eventDate),
    event: `Promotion: 26A increment and grade pay increased to ${nextGp}`,
    commission: "SIXTH",
    basic: newState.basic,
    gradePay: newState.gradePay,
    total: newState.total,
  });

  const nextAcpAfterPromo = acpMilestones
    .filter((m) => !usedAcpYears.has(m.years) && m.date > eventDate)
    .sort((a, b) => a.date.getTime() - b.date.getTime())[0];
  if (nextAcpAfterPromo) usedAcpYears.add(nextAcpAfterPromo.years);

  return {
    state: newState,
    firstDone:
      isSameDay(eventDate, annualIncDate) || eventDate > annualIncDate ? true : firstDone,
  };
}

// `getFifthBasicsForScale` moved to `src/lib/pay-utils.ts` and is imported above.

function normalizeQualificationConfig(
  config: QualificationConfig | undefined,
  templates: Record<string, QualificationOption>
): QualificationConfig | undefined {
  if (!config) return undefined;

  const resolvedFromRefs = (config.optionRefs ?? [])
    .map((ref) => templates[ref])
    .filter((opt): opt is QualificationOption => Boolean(opt));

  const combined = [...resolvedFromRefs, ...(config.options ?? [])];
  if (!combined.length) {
    return { options: [] };
  }

  // Keep the first occurrence of each option id to avoid accidental duplicates.
  const uniqueById = new Map<string, QualificationOption>();
  for (const opt of combined) {
    // Later values win so post-local or inline options can override template defaults.
    uniqueById.set(opt.id, opt);
  }

  return { options: Array.from(uniqueById.values()) };
}

function normalizePostPayFixations(input: PostPayFixationsFile): PostPayFixation[] {
  if (Array.isArray(input)) {
    return input;
  }

  function isPostNode(value: unknown): value is PostPayFixation {
    if (!value || typeof value !== "object") return false;
    const candidate = value as Record<string, unknown>;
    return (
      typeof candidate.name === "string" ||
      "pay1989" in candidate ||
      "fifth" in candidate ||
      "sixth" in candidate ||
      "seventh" in candidate
    );
  }

  function pathToId(pathParts: string[]): string {
    return pathParts.join("-").toLowerCase();
  }

  function pathToLabel(pathParts: string[]): string {
    return pathParts
      .map((part) =>
        part
          .split("-")
          .map((segment) => (segment ? segment[0].toUpperCase() + segment.slice(1) : segment))
          .join(" ")
      )
      .join(" > ");
  }

  function flattenHierarchy(root: Record<string, unknown>): PostPayFixation[] {
    const flattened: PostPayFixation[] = [];

    const walk = (node: unknown, path: string[]) => {
      if (!node || typeof node !== "object") return;

      if (isPostNode(node)) {
        const post = node as PostPayFixation;
        flattened.push({
          ...post,
          id: post.id || pathToId(path),
          name: post.name || pathToLabel(path),
        });
        return;
      }

      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        walk(value, [...path, key]);
      }
    };

    walk(root, []);
    return flattened;
  }

  const templates = input.qualificationOptionTemplates ?? {};
  const basePosts = "posts" in input ? (input.posts ?? []) : flattenHierarchy(input.hierarchy ?? {});

  return basePosts.map((post) => {
    const postTemplates = {
      ...templates,
      ...(post.qualificationOptionTemplates ?? {}),
    };
    const qualification1989Config = post.qualification1989 ?? post.pay1989?.qualification1989;
    const qualificationFifthConfig = post.qualificationFifth ?? post.fifth?.qualificationFifth;

    const selectionGrade = post.selectionGrade;
    const acpSpecialRule = selectionGrade
      ? {
          rule: post.acpSpecialRule?.rule ?? "selection-grade",
          effectiveDate: post.acpSpecialRule?.effectiveDate ?? "2006-01-01",
          ...post.acpSpecialRule,
          selectionGrade,
        }
      : post.acpSpecialRule;

    return {
      ...post,
      qualification1989: normalizeQualificationConfig(qualification1989Config, postTemplates),
      qualificationFifth: normalizeQualificationConfig(qualificationFifthConfig, postTemplates),
      acpSpecialRule,
    };
  });
}

function sortScaleIds(scaleIds: string[]): string[] {
  return [...scaleIds].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

// `getNextScaleNo` moved to `src/lib/pay-utils.ts` and is imported above.


function getFifthRevisedScaleNo(
  selectedPost: PostPayFixation | null,
  currentFifthScaleNo: string,
  fifthTables: Record<string, FifthScale>
): string | undefined {
  return (
    selectedPost?.["fifth-1"]?.scaleNo ??
    ((currentFifthScaleNo === "9" || selectedPost?.fifth?.scaleNo === "9") && fifthTables["9A"]
      ? "9A"
      : undefined)
  );
}

function applyFifthRevisedOrderIfEligible(params: {
  currentDate: Date;
  cutoffDate: Date;
  state: PayState;
  currentFifthScaleNo: string;
  fifthRevisedScaleNo?: string;
  alreadyApplied: boolean;
  fifthTables: Record<string, FifthScale>;
}): {
  currentDate: Date;
  state: PayState;
  currentFifthScaleNo: string;
  applied: boolean;
  timelineEntry?: TimelineEntry;
} {
  // On 01-07-1998, move the current basic to the first cell at or above it in
  // the configured revised Fifth scale.
  const {
    currentDate,
    cutoffDate,
    state,
    currentFifthScaleNo,
    fifthRevisedScaleNo,
    alreadyApplied,
    fifthTables,
  } = params;

  if (alreadyApplied || !fifthRevisedScaleNo || !fifthTables[fifthRevisedScaleNo]) {
    return { currentDate, state, currentFifthScaleNo, applied: alreadyApplied };
  }

  const effectiveDate = ORDER_RULES.fifthRevisedOrder.effectiveDate;
  if (effectiveDate < currentDate || effectiveDate >= cutoffDate) {
    return { currentDate, state, currentFifthScaleNo, applied: alreadyApplied };
  }

  const updatedDate = new Date(effectiveDate.getFullYear(), effectiveDate.getMonth(), effectiveDate.getDate());
  const revisedBasics = getBasicsFromTables(fifthTables, (_table, key) => key === fifthRevisedScaleNo);
  const revisedBasic = getFirstBasicAtOrAbove(revisedBasics, state.basic);
  const updatedState: PayState = {
    commission: "fifth",
    basic: revisedBasic,
  };

  const timelineEntry: TimelineEntry = {
    date: formatDate(updatedDate),
    event: `${ORDER_RULES.fifthRevisedOrder.eventPrefix} dated ${formatDate(ORDER_RULES.fifthRevisedOrder.orderDate)} (effective ${formatDate(ORDER_RULES.fifthRevisedOrder.effectiveDate)}) to Scale ${fifthRevisedScaleNo}, revised pay ${extractRangeLabel(fifthTables[fifthRevisedScaleNo]?.revisedRange)}`,
    commission: "FIFTH",
    basic: updatedState.basic,
    };

    return {
    currentDate: updatedDate,
    state: updatedState,
    currentFifthScaleNo: fifthRevisedScaleNo,
    applied: true,
    timelineEntry,
  };
}



// `getPay1989BasicsForOption` moved to `src/lib/pay-utils.ts` and is imported above.

function buildOrderContextsFromMainTimeline(timeline: TimelineEntry[]): RetrospectiveContext[] {
  const rowsInRange = (startDate: Date, endDate: Date) =>
    timeline.filter((row) => {
      const rowDate = parseDisplayDate(row.date);
      return !!rowDate && rowDate >= startDate && rowDate <= endDate;
    });

  return ORDER_RULES.retrospectiveContexts
    .map((ctx) => ({
      id: ctx.id,
      title: ctx.title,
      revisionEffectiveDate: ctx.revisionEffectiveDate,
      orderDate: ctx.orderDate,
      timeline:
        ctx.id === "fifth-acp-retrospective"
          ? rowsInRange(ctx.revisionEffectiveDate, ctx.orderDate)
          : rowsInRange(ctx.revisionEffectiveDate, ctx.orderDate),
    }))
    .filter((ctx) => ctx.timeline.length > 0);
}

function getSixthGradePaySteps(sixthTables: Record<string, SixthScale>): number[] {
  const gps = new Set<number>();
  for (const table of Object.values(sixthTables)) {
    if (table.gradePay) gps.add(Number(table.gradePay));
    for (const row of table.entries ?? []) gps.add(row.gradePay);
  }
  return Array.from(gps)
    .filter((gp) => Number.isFinite(gp) && gp > 0)
    .sort((a, b) => a - b);
}

// ACP transition and commission-specific increment handlers moved to src/lib/pay-utils.ts

function getLevelNumber(level: string): number {
  return Number(level.replace("L-", ""));
}

function resolveLevelFromGradePay(data: SeventhFixationData, gradePay: number): string | null {
  const allMappings: Array<{ gradePay: number; level: string }> = [];

  for (const scale of data.payScales) {
    for (const mapping of scale.gradePayMappings) {
      allMappings.push({ gradePay: mapping.gradePay, level: mapping.level });
    }
  }

  if (!allMappings.length) return null;

  const exactLevels = allMappings
    .filter((m) => m.gradePay === gradePay)
    .map((m) => m.level)
    .sort((a, b) => getLevelNumber(a) - getLevelNumber(b));

  if (exactLevels.length) {
    return exactLevels[0] ?? null;
  }

  // Fallback for non-standard Sixth grade pays: map to nearest available GP level.
  const sortedMappings = allMappings
    .slice()
    .sort((a, b) => (a.gradePay - b.gradePay) || (getLevelNumber(a.level) - getLevelNumber(b.level)));

  const higherOrEqual = sortedMappings.find((m) => m.gradePay >= gradePay);
  if (higherOrEqual) return higherOrEqual.level;

  return sortedMappings[sortedMappings.length - 1]?.level ?? null;
}

function getFifthToSixthCandidates(
  fifthScaleNo: string,
  fifthTables: Record<string, FifthScale>,
  sixthTables: Record<string, SixthScale>
): SixthFixationCandidate[] {
  const fifthScale = fifthTables[fifthScaleNo];
  const fifthRange = fifthScale?.revisedRange;
  const allTableNos = Object.keys(sixthTables).sort((a, b) => Number(a) - Number(b));

  const exactCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return table?.existingScale === fifthScaleNo && (!fifthRange || table.range === fifthRange);
  });

  const rangeCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return Boolean(fifthRange) && table?.range === fifthRange;
  });

  const scaleCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return table?.existingScale === fifthScaleNo;
  });

  const rankedCandidates =
    exactCandidates.length > 0
      ? exactCandidates
      : rangeCandidates.length > 0
        ? rangeCandidates
        : scaleCandidates.length > 0
          ? scaleCandidates
          : [];

  return rankedCandidates.map((tableNo) => ({
    tableNo,
    existingScale: sixthTables[tableNo]?.existingScale,
    range: sixthTables[tableNo]?.range ?? "",
    gradePay: Number(sixthTables[tableNo]?.gradePay ?? 0),
  }));
}

function applyFifthToSixthFixation(
  fifthBasic: number,
  fifthScaleNo: string,
  fifthTables: Record<string, FifthScale>,
  sixthTables: Record<string, SixthScale>,
  preferredTableNo?: string
): {
  basic: number;
  gradePay: number;
  total: number;
  tableNo: string;
  selectionMode: "manual-table" | "auto-lowest-gp" | "fallback-first-table";
  candidateCount: number;
} | null {
  // Candidate tables are ranked exact match, range match, scale match, then first-table fallback.
  const candidates = getFifthToSixthCandidates(fifthScaleNo, fifthTables, sixthTables);
  const allTableNos = Object.keys(sixthTables).sort((a, b) => Number(a) - Number(b));
  const fallbackTableNo = allTableNos[0];
  const candidateTableNos = candidates.map((item) => item.tableNo);

  const hasManualTable = Boolean(preferredTableNo) && candidateTableNos.includes(preferredTableNo ?? "");
  const selectedTableNo = hasManualTable
    ? (preferredTableNo as string)
    : candidates
        .slice()
        .sort((a, b) => (a.gradePay - b.gradePay) || (Number(a.tableNo) - Number(b.tableNo)))[0]
        ?.tableNo ?? fallbackTableNo;

  const selected = sixthTables[selectedTableNo];

  const matched = matchFixationEntry(selected?.entries ?? [], fifthBasic);
  if (!matched) return null;

  return {
    basic: matched.revisedPay,
    gradePay: matched.gradePay,
    total: matched.totalPay,
    tableNo: selectedTableNo,
    selectionMode:
      hasManualTable
        ? "manual-table"
        : candidates.length > 0
          ? "auto-lowest-gp"
          : "fallback-first-table",
    candidateCount: candidates.length,
  };
}

function applySixthToSeventhFixation(
  sixthBasic: number,
  sixthGradePay: number,
  seventhData: SeventhFixationData,
  preferredLevel?: string
): { basic: number; level: string; total: number } | null {
  const level = preferredLevel && seventhData.payMatrix[preferredLevel]
    ? preferredLevel
    : resolveLevelFromGradePay(seventhData, sixthGradePay);
  if (!level) return null;

  const steps = seventhData.payMatrix[level]?.steps;
  if (!steps?.length) return null;

  // Seventh fixation: (Sixth basic + grade pay) * fitment factor, rounded to
  // the nearest rupee, then mapped to the equal or next higher matrix cell.
  const multiplied = Math.round((sixthBasic + sixthGradePay) * seventhData.fitmentFactor);
  const matrixCell = steps.find((step) => step >= multiplied) ?? steps[steps.length - 1];

  return {
    basic: matrixCell,
    level,
    total: matrixCell,
  };
}

// Seventh-commission increment and ACP transition helpers moved to src/lib/pay-utils.ts

function apply1989ToFifthFixation(
  pay1989Basic: number,
  pay1989RevisedScale: string,
  pay1989RevisedRange: string,
  fifthTables: Record<string, FifthScale>
): {
  basic: number;
  fifthScaleNo: string;
  selectionMode: "map-existing-scale" | "map-range" | "fallback-first-table";
} | null {
  // Prefer revised-scale mapping, then range mapping, then the first Fifth table.
  const mappedScaleNo = pay1989RevisedScale;
  const mappedByScale = mappedScaleNo ? fifthTables[mappedScaleNo] : undefined;

  const byRange = Object.keys(fifthTables)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .find((scaleNo) => fifthTables[scaleNo]?.range === pay1989RevisedRange);

  const fallbackScaleNo = sortScaleIds(Object.keys(fifthTables))[0];

  const selectedScaleNo = mappedByScale
    ? mappedScaleNo
    : byRange
      ? byRange
      : fallbackScaleNo;

  const selected = fifthTables[selectedScaleNo];
  const matched = matchFixationEntry(selected?.entries ?? [], pay1989Basic);
  if (!matched) return null;

  return {
    basic: matched.revisedPay,
    fifthScaleNo: selectedScaleNo,
    selectionMode: mappedByScale
      ? "map-existing-scale"
      : byRange
        ? "map-range"
        : "fallback-first-table",
  };
}

async function loadAllData() {
  if (
    pay1989TablesCache &&
    fifthTablesCache &&
    sixthTablesCache &&
    seventhDataCache &&
    postPayFixationsCache
  ) {
    return {
      pay1989Tables: pay1989TablesCache,
      fifthTables: fifthTablesCache,
      sixthTables: sixthTablesCache,
      seventhData: seventhDataCache,
      postPayFixations: postPayFixationsCache,
    };
  }

  const [pay1989Res, fifthRes, sixthRes, seventhRes, postsRes] = await Promise.all([
    fetch("/files/rules/pay-scale-rules/1989/fixation-tables.json", { cache: "no-store" }),
    fetch("/files/rules/pay-scale-rules/fifth/fixation-tables.json", { cache: "no-store" }),
    fetch("/files/rules/pay-scale-rules/sixth/fixation-tables.json", { cache: "no-store" }),
    fetch("/files/rules/pay-scale-rules/seventh/fixation-tables.json", { cache: "no-store" }),
    fetch("/files/rules/pay-scale-rules/post-pay-fixations.json", { cache: "no-store" }),
  ]);

  const [pay1989Tables, fifthTables, sixthTables, seventhData, rawPostPayFixations] = await Promise.all([
    pay1989Res.json() as Promise<Record<string, Pay1989Scale>>,
    fifthRes.json() as Promise<Record<string, FifthScale>>,
    sixthRes.json() as Promise<Record<string, SixthScale>>,
    seventhRes.json() as Promise<SeventhFixationData>,
    postsRes.json() as Promise<PostPayFixationsFile>,
  ]);

  const postPayFixations = normalizePostPayFixations(rawPostPayFixations);

  // Preload any ACP special rule files referenced by posts so client code
  // can access the parsed rule objects synchronously during calculation.
  try {
    const ruleFiles = Array.from(
      new Set(postPayFixations.map((p) => p.acpSpecialRuleFile).filter(Boolean) as string[])
    );
    if (ruleFiles.length) {
      const ruleMap: Record<string, AcpSpecialRule | null> = {};
      await Promise.all(
        ruleFiles.map((fn) =>
          fetch(`/files/rules/pay-scale-rules/${fn}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
            .then((json) => {
              ruleMap[fn] = (json as AcpSpecialRule) ?? null;
            })
        )
      );

      for (const post of postPayFixations) {
        if (post.acpSpecialRuleFile && ruleMap[post.acpSpecialRuleFile]) {
          post.acpSpecialRule = ruleMap[post.acpSpecialRuleFile] ?? undefined;
        }
      }
    }
  } catch {
    // Non-fatal: if preloading fails, posts will simply not have acpSpecialRule.
  }

  pay1989TablesCache = pay1989Tables;
  fifthTablesCache = fifthTables;
  sixthTablesCache = sixthTables;
  seventhDataCache = seventhData;
  postPayFixationsCache = postPayFixations;

  return { pay1989Tables, fifthTables, sixthTables, seventhData, postPayFixations };
}

export default function PayFixationIncrementCalculatorPage() {
  const defaultJoiningDate = "1989-09-01";
  const defaultRetirementDate = dateToIso(new Date());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pay1989Tables, setPay1989Tables] = useState<Record<string, Pay1989Scale>>({});
  const [fifthTables, setFifthTables] = useState<Record<string, FifthScale>>({});
  const [sixthTables, setSixthTables] = useState<Record<string, SixthScale>>({});
  const [seventhData, setSeventhData] = useState<SeventhFixationData | null>(null);
  const [postPayFixations, setPostPayFixations] = useState<PostPayFixation[]>([]);

  const [joiningDate, setJoiningDate] = useState(defaultJoiningDate);
  const [joiningDateInput, setJoiningDateInput] = useState(isoToDisplayDate(defaultJoiningDate));
  const [joiningDateError, setJoiningDateError] = useState("");
  const [retirementDate, setRetirementDate] = useState(defaultRetirementDate);
  const [retirementDateInput, setRetirementDateInput] = useState(isoToDisplayDate(defaultRetirementDate));
  const [retirementDateError, setRetirementDateError] = useState("");
  const [selectedPostId, setSelectedPostId] = useState("");
  const joiningInputRef = useRef<HTMLInputElement>(null);
  const joiningDatePickerRef = useRef<HTMLInputElement>(null);
  const joiningDateDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retirementInputRef = useRef<HTMLInputElement>(null);
  const retirementDatePickerRef = useRef<HTMLInputElement>(null);
  const retirementDateDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pay1989RevisedKey, setPay1989RevisedKey] = useState("");
  const [pay1989Basic, setPay1989Basic] = useState("750");
  const [qualificationMode, setQualificationMode] = useState<QualificationMode>("none");

  const [fifthScaleNo, setFifthScaleNo] = useState("1");
  const [fifthBasic, setFifthBasic] = useState("2550");
  const [sixthTableOverride, setSixthTableOverride] = useState("");

  const [sixthBasic, setSixthBasic] = useState("4750");
  const [sixthGradePay, setSixthGradePay] = useState("1300");
  const [seventhLevel, setSeventhLevel] = useState("");
  const [seventhBasic, setSeventhBasic] = useState("");
  // debug panel removed in production flow
  const [promotions, setPromotions] = useState<string[]>([]);
  const [promotionDate, setPromotionDate] = useState<string>(""); // ISO yyyy-mm-dd
  const [promotionInputDisplay, setPromotionInputDisplay] = useState<string>(""); // DD/MM/YYYY-like display
  const promotionInputRef = useRef<HTMLInputElement>(null);
  const promotionDatePickerRef = useRef<HTMLInputElement>(null);
  const promotionDateDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadAllData()
      .then(({ pay1989Tables: p89, fifthTables: f, sixthTables: s, seventhData: sv, postPayFixations: posts }) => {
        setPay1989Tables(p89);
        setFifthTables(f);
        setSixthTables(s);
        setSeventhData(sv);
        setPostPayFixations(posts);

        const firstLevel = Object.keys(sv.payMatrix).sort((a, b) => getLevelNumber(a) - getLevelNumber(b))[0];
        const firstStep = firstLevel ? sv.payMatrix[firstLevel]?.steps[0] : undefined;
        setSeventhLevel(firstLevel ?? "");
        setSeventhBasic(firstStep !== undefined ? String(firstStep) : "");

        const selectablePosts = posts.filter((post) => !post.promotionOnly && post.id !== PRINCIPAL_POST_ID);
        const defaultPost = selectablePosts.find((post) => post.id === "state-education-service-teacher-grade3") ?? selectablePosts[0];
        const defaultMapping = getMappedPostInputs(defaultPost ?? null, defaultJoiningDate, p89, f, sv);
        if (selectablePosts.length) {
          setSelectedPostId((prev) => (
            prev && selectablePosts.some((post) => post.id === prev) ? prev : defaultPost.id
          ));
          if (defaultMapping.pay1989RevisedKey) setPay1989RevisedKey(defaultMapping.pay1989RevisedKey);
          if (defaultMapping.fifthScaleNo) setFifthScaleNo(defaultMapping.fifthScaleNo);
          if (defaultMapping.sixthGradePay) setSixthGradePay(defaultMapping.sixthGradePay);
          if (defaultMapping.seventhLevel) setSeventhLevel(defaultMapping.seventhLevel);
          if (defaultMapping.seventhBasic !== undefined) setSeventhBasic(defaultMapping.seventhBasic);
        } else {
          setSelectedPostId(OTHER_POST_ID);
        }

        const p89Keys = Object.keys(p89).sort((a, b) => Number(a) - Number(b));
        if (p89Keys.length) {
          const first = p89[p89Keys[0]];
          if (first && !defaultMapping.pay1989RevisedKey) {
            setPay1989RevisedKey(`${first.revisedScale}||${first.revisedRange}`);
          }
        }

        const fifthKeys = sortScaleIds(Object.keys(f));
        if (fifthKeys.length) {
          setFifthScaleNo((prev) => (f[prev] ? prev : fifthKeys[0]));
        }
      })
      .catch(() => {
        setLoadError("Failed to load pay fixation tables.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  // debug panel useEffect removed

  useEffect(() => {
    return () => {
      if (joiningDateDebounceRef.current) {
        clearTimeout(joiningDateDebounceRef.current);
      }
      if (retirementDateDebounceRef.current) {
        clearTimeout(retirementDateDebounceRef.current);
      }
    };
  }, []);

  const fifthScaleOptions = useMemo(() => sortScaleIds(Object.keys(fifthTables)), [fifthTables]);

  const pay1989RevisedOptions = useMemo(
    () => {
      const unique = new Map<string, Pay1989RevisedOption>();

      for (const table of Object.values(pay1989Tables)) {
        const key = `${table.revisedScale}||${table.revisedRange}`;
        if (!unique.has(key)) {
          unique.set(key, {
            key,
            revisedScale: String(table.revisedScale),
            revisedRange: table.revisedRange,
          });
        }
      }

      return Array.from(unique.values()).sort((a, b) => {
        const cmp = a.revisedScale.localeCompare(b.revisedScale, undefined, {
          numeric: true,
          sensitivity: "base",
        });
        if (cmp !== 0) return cmp;
        return a.revisedRange.localeCompare(b.revisedRange, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      });
    },
    [pay1989Tables]
  );

  const effectivePay1989RevisedKey = pay1989RevisedOptions.some((opt) => opt.key === pay1989RevisedKey)
    ? pay1989RevisedKey
    : pay1989RevisedOptions[0]?.key ?? "";
  const selectedPay1989Revised = useMemo(
    () => pay1989RevisedOptions.find((opt) => opt.key === effectivePay1989RevisedKey) ?? null,
    [effectivePay1989RevisedKey, pay1989RevisedOptions]
  );

  const pay1989Basics = useMemo(() => {
    if (!selectedPay1989Revised) return [] as number[];
    const opt = selectedPay1989Revised;
    return getBasicsFromTables<Pay1989Scale>(
      pay1989Tables,
      (table) => String(table?.revisedScale) === opt.revisedScale && table?.revisedRange === opt.revisedRange
    );
  }, [selectedPay1989Revised, pay1989Tables]);

  const fifthBasics = useMemo(() => {
    return getBasicsFromTables(fifthTables, (_table, key) => key === fifthScaleNo);
  }, [fifthScaleNo, fifthTables]);

  const seventhLevels = useMemo(
    () => Object.keys(seventhData?.payMatrix ?? {}).sort((a, b) => getLevelNumber(a) - getLevelNumber(b)),
    [seventhData]
  );

  const effectiveSeventhLevel = seventhLevels.includes(seventhLevel) ? seventhLevel : seventhLevels[0] ?? "";
  const seventhBasics = useMemo(
    () => (effectiveSeventhLevel ? seventhData?.payMatrix[effectiveSeventhLevel]?.steps ?? [] : []),
    [seventhData, effectiveSeventhLevel]
  );
  const effectiveSeventhBasic = seventhBasics.includes(Number(seventhBasic))
    ? seventhBasic
    : seventhBasics.length
      ? String(seventhBasics[0])
      : "";

  const fifthToSixthCandidates = useMemo(() => {
    if (!Object.keys(fifthTables).length || !Object.keys(sixthTables).length) {
      return [] as SixthFixationCandidate[];
    }
    return getFifthToSixthCandidates(fifthScaleNo, fifthTables, sixthTables);
  }, [fifthScaleNo, fifthTables, sixthTables]);

  const effectiveSixthTableOverride = fifthToSixthCandidates.some((item) => item.tableNo === sixthTableOverride)
    ? sixthTableOverride
    : "";

  const handleJoiningDateInputChange = (rawValue: string) => {
    const previousValue = joiningDateInput;
    const formatted = formatDateInputValue(rawValue, previousValue, joiningInputRef, setJoiningDateInput);

    const validationError = validateDisplayDate(formatted);
    setJoiningDateError(validationError);

    // Debounce the expensive date parsing and state update
    if (joiningDateDebounceRef.current) {
      clearTimeout(joiningDateDebounceRef.current);
    }

    joiningDateDebounceRef.current = setTimeout(() => {
      const parsed = parseDisplayDate(formatted);
      if (parsed) {
        const iso = dateToIso(parsed);
        setJoiningDate((prev) => (prev === iso ? prev : iso));
        applyPostMapping(selectedPostId, iso);
      }
    }, 800);
  };

  const handleJoiningDateBlur = () => {
    // Clear any pending debounce timer
    if (joiningDateDebounceRef.current) {
      clearTimeout(joiningDateDebounceRef.current);
      joiningDateDebounceRef.current = null;
    }

    const validationError = validateDisplayDate(joiningDateInput);
    setJoiningDateError(validationError);

    const parsed = parseDisplayDate(joiningDateInput);
    if (parsed) {
      const iso = dateToIso(parsed);
      setJoiningDate(iso);
      setJoiningDateInput(isoToDisplayDate(iso));
      applyPostMapping(selectedPostId, iso);
      const retirementParsed = parseDisplayDate(retirementDateInput);
      if (retirementParsed && retirementParsed < parsed) {
        setRetirementDateError("Retirement date must be on or after joining date");
      } else if (retirementParsed) {
        setRetirementDateError("");
      }
    }
  };

  const handleRetirementDateInputChange = (rawValue: string) => {
    const previousValue = retirementDateInput;
    const formatted = formatDateInputValue(rawValue, previousValue, retirementInputRef, setRetirementDateInput);

    const validationError = validateDisplayDate(formatted);
    setRetirementDateError(validationError);

    if (retirementDateDebounceRef.current) {
      clearTimeout(retirementDateDebounceRef.current);
    }

    retirementDateDebounceRef.current = setTimeout(() => {
      const parsed = parseDisplayDate(formatted);
      const joinParsed = parseInputDate(joiningDate);
      if (parsed && (!joinParsed || parsed >= joinParsed)) {
        const iso = dateToIso(parsed);
        setRetirementDate((prev) => (prev === iso ? prev : iso));
      }
    }, 800);
  };

  const handleRetirementDateBlur = () => {
    if (retirementDateDebounceRef.current) {
      clearTimeout(retirementDateDebounceRef.current);
      retirementDateDebounceRef.current = null;
    }

    const validationError = validateDisplayDate(retirementDateInput);
    setRetirementDateError(validationError);

    const parsed = parseDisplayDate(retirementDateInput);
    const joinParsed = parseInputDate(joiningDate);
    if (parsed) {
      if (joinParsed && parsed < joinParsed) {
        setRetirementDateError("Retirement date must be on or after joining date");
        return;
      }
      const iso = dateToIso(parsed);
      setRetirementDate(iso);
      setRetirementDateInput(isoToDisplayDate(iso));
    }
  };

  const handlePromotionInputChange = (rawValue: string) => {
    const previousValue = promotionInputDisplay;
    const formatted = formatDateInputValue(rawValue, previousValue, promotionInputRef, setPromotionInputDisplay);

    if (promotionDateDebounceRef.current) {
      clearTimeout(promotionDateDebounceRef.current);
    }

    promotionDateDebounceRef.current = setTimeout(() => {
      const parsed = parseDisplayDate(formatted);
      if (parsed) {
        const iso = dateToIso(parsed);
        setPromotionDate((prev) => (prev === iso ? prev : iso));
      }
    }, 800);
  };

  const handlePromotionBlur = () => {
    if (promotionDateDebounceRef.current) {
      clearTimeout(promotionDateDebounceRef.current);
      promotionDateDebounceRef.current = null;
    }

    const parsed = parseDisplayDate(promotionInputDisplay);
    if (parsed) {
      const iso = dateToIso(parsed);
      setPromotionDate(iso);
      setPromotionInputDisplay(isoToDisplayDate(iso));
    } else {
      setPromotionInputDisplay("");
      setPromotionDate("");
    }
  };

  const addPromotion = () => {
    let iso = promotionDate;
    if (!iso) {
      const parsed = parseDisplayDate(promotionInputDisplay);
      if (!parsed) return;
      iso = dateToIso(parsed);
    }
    setPromotions((prev) => {
      if (prev.includes(iso)) return prev;
      return [...prev, iso].sort();
    });
    setPromotionDate("");
    setPromotionInputDisplay("");
  };

  const removePromotion = (idx: number) => {
    setPromotions((prev) => prev.filter((_, i) => i !== idx));
  };

  const startCommission = useMemo(() => {
    const dt = parseInputDate(joiningDate);
    if (!dt) return null;
    return resolveStartingCommission(dt);
  }, [joiningDate]);

  const nextCommissionDate = useMemo(() => {
    if (!startCommission) return null;
    return getNextCommissionDate(startCommission);
  }, [startCommission]);

  const selectedPost = useMemo(
    () => postPayFixations.find((post) => post.id === selectedPostId) ?? null,
    [postPayFixations, selectedPostId]
  );
  const applyPostMapping = (postId: string, joiningDateValue: string) => {
    const mapped = getMappedPostInputs(
      postPayFixations.find((post) => post.id === postId) ?? null,
      joiningDateValue,
      pay1989Tables,
      fifthTables,
      seventhData
    );
    if (mapped.pay1989RevisedKey) setPay1989RevisedKey(mapped.pay1989RevisedKey);
    if (mapped.fifthScaleNo) setFifthScaleNo(mapped.fifthScaleNo);
    if (mapped.sixthGradePay) setSixthGradePay(mapped.sixthGradePay);
    if (mapped.seventhLevel) setSeventhLevel(mapped.seventhLevel);
    if (mapped.seventhBasic !== undefined) setSeventhBasic(mapped.seventhBasic);
  };
  const handlePostSelectionChange = (postId: string) => {
    setSelectedPostId(postId);
    applyPostMapping(postId, joiningDate);
  };
  const activeQualificationConfig = useMemo(() => {
    if (!selectedPost || !startCommission) return null;
    if (startCommission === "pay1989") {
      return selectedPost.qualification1989 ?? selectedPost.qualificationFifth ?? null;
    }
    if (startCommission === "fifth") {
      return selectedPost.qualificationFifth ?? null;
    }
    return null;
  }, [selectedPost, startCommission]);
  const qualificationOptions = useMemo(
    () => activeQualificationConfig?.options ?? [],
    [activeQualificationConfig]
  );
  const effectiveQualificationMode =
    qualificationMode !== "none" && qualificationOptions.some((opt) => opt.id === qualificationMode)
      ? qualificationMode
      : "none";
  const selectedQualificationOption = useMemo(
    () =>
      effectiveQualificationMode === "none"
        ? null
        : qualificationOptions.find((opt) => opt.id === effectiveQualificationMode) ?? null,
    [effectiveQualificationMode, qualificationOptions]
  );
  const fifthTransitionQualificationFloor = useMemo(() => {
    if (!selectedPost || effectiveQualificationMode === "none") return null;
    const option = (selectedPost.qualificationFifth?.options ?? []).find(
      (opt) => opt.id === effectiveQualificationMode
    );
    if (!option?.entryBasicFloor || option.entryBasicFloor <= 0) return null;
    return option.entryBasicFloor;
  }, [selectedPost, effectiveQualificationMode]);

  const effectivePay1989Basic =
    selectedPostId !== OTHER_POST_ID && startCommission === "pay1989" && pay1989Basics.length
      ? String(getFirstBasicAtOrAbove(
        pay1989Basics,
        selectedQualificationOption?.entryBasicFloor && selectedQualificationOption.entryBasicFloor > 0
          ? selectedQualificationOption.entryBasicFloor
          : pay1989Basics[0]
      ))
      : pay1989Basic;
  const effectiveFifthBasic =
    startCommission === "fifth" && fifthBasics.length
      ? String(getFirstBasicAtOrAbove(
        fifthBasics,
        selectedQualificationOption?.entryBasicFloor && selectedQualificationOption.entryBasicFloor > 0
          ? selectedQualificationOption.entryBasicFloor
          : fifthBasics[0]
      ))
      : fifthBasic;

  const calculation = useMemo(() => {
    if (loading || loadError || !seventhData) {
      return { error: loadError, result: null as CalculationOutput | null };
    }

    const join = parseInputDate(joiningDate);
    if (!join) {
      return {
        error: "Please enter a valid joining date.",
        result: null as CalculationOutput | null,
      };
    }

    const retirement = parseInputDate(retirementDate);
    if (!retirement) {
      return {
        error: "Please enter a valid retirement date.",
        result: null as CalculationOutput | null,
      };
    }

    const asOf = new Date(retirement.getFullYear(), retirement.getMonth(), retirement.getDate());
    if (asOf < join) {
      return {
        error: "Retirement date must be on or after joining date.",
        result: null as CalculationOutput | null,
      };
    }

    const commission = resolveStartingCommission(join);
    const transitionDate = getNextCommissionDate(commission);
    const selectedRevised = selectedPay1989Revised;
    // Post-specific behavior is driven from `selectedPost.acpSpecialRule` in the data.
    // Avoid any hardcoded checks for post ids.
    const acpMilestones = computeAcpMilestones(join);
    const usedAcpYears = new Set<number>();
    const macpEffectiveDate = new Date(2023, 3, 1); // 01 Apr 2023
    let macpApplied = false;

    // Helper: apply MACP insertion if last ACP is in 01-01-2016..31-03-2023
    function applyMacpIfNeeded(referenceDate?: Date) {
      try {
        const refDate = referenceDate ?? asOf;
        const macpWindowStart = new Date(2016, 0, 1);
        const macpWindowEnd = new Date(2023, 2, 31); // 31 Mar 2023

        // If the overall timeline does not reach MACP effective date, skip.
        if (macpEffectiveDate > asOf) return;

        const acpRows = timeline.filter((r) => /ACP/i.test(r.event ?? ""));
        const acpDates = acpRows
          .map((r) => parseDisplayDate(r.date))
          .filter((d): d is Date => Boolean(d))
          .sort((a, b) => a.getTime() - b.getTime());
        const lastAcpDate = acpDates.length ? acpDates[acpDates.length - 1] : null;

        if (!lastAcpDate) return;
        if (!(lastAcpDate >= macpWindowStart && lastAcpDate <= macpWindowEnd)) return;

        // Do not apply MACP for processing dates before the effective date.
        if (macpEffectiveDate > refDate) return;

        if (!seventhData) return;

        const alreadyHas = timeline.some((r) => {
          const d = parseDisplayDate(r.date);
          return d && isSameDay(d, macpEffectiveDate) && /MACP/i.test(r.event ?? "");
        });

        const insertIndex = timeline.findIndex((r) => {
          const d = parseDisplayDate(r.date);
          return d && d.getTime() >= macpEffectiveDate.getTime();
        });

        const beforeRow = timeline
          .filter((r) => {
            const d = parseDisplayDate(r.date);
            return d && d.getTime() < macpEffectiveDate.getTime();
          })
          .at(-1) ?? timeline[0];

        if (!beforeRow) return;

        const prevBasic = Number(beforeRow.basic ?? 0);
        let prevLevel = beforeRow.level ?? null;
        if (!prevLevel && beforeRow.gradePay && seventhData) {
          prevLevel = resolveLevelFromGradePay(seventhData, Number(beforeRow.gradePay ?? 0));
        }

        if (!prevLevel) return;

        const currentLevelNumber = Number(prevLevel.replace("L-", ""));
        const numericNextLevel = `L-${currentLevelNumber + 1}`;
        const promotionPostId = selectedPost?.selectionGrade?.nextPostId;
        const promotionPost = promotionPostId
          ? postPayFixations.find((post) => post.id === promotionPostId)
          : undefined;
        // MACP fixes pay at the configured next promotional post's level, but
        // the selected post itself remains unchanged in the calculation.
        const nextLevel = promotionPost?.seventh?.level && seventhData.payMatrix[promotionPost.seventh.level]
          ? promotionPost.seventh.level
          : numericNextLevel;
        const nextSteps = seventhData.payMatrix[nextLevel]?.steps ?? [];
        if (!nextSteps.length) return;

        const nextBasic = nextSteps.find((s) => s > prevBasic) ?? nextSteps[nextSteps.length - 1] ?? prevBasic;
        const macpEntry: TimelineEntry = {
          date: formatDate(macpEffectiveDate),
          event: `MACP: pay level change effective ${formatDate(macpEffectiveDate)} (shifted to ${nextLevel} at basic ₹${nextBasic})`,
          commission: "SEVENTH",
          basic: nextBasic,
          level: nextLevel,
          total: nextBasic,
        };

        if (!alreadyHas) {
          if (insertIndex === -1) timeline.push(macpEntry);
          else timeline.splice(insertIndex, 0, macpEntry);
        }

        // Update `state` to the last row on-or-before the provided reference date
        const lastRowOnOrBefore = timeline
          .filter((r) => {
            const d = parseDisplayDate(r.date);
            return d && d.getTime() <= refDate.getTime();
          })
          .at(-1);

        if (lastRowOnOrBefore) {
          const mapCommission = (c?: string) => {
            if (!c) return state.commission;
            const cu = c.toUpperCase();
            if (cu === "1989") return "pay1989";
            if (cu === "FIFTH") return "fifth";
            if (cu === "SIXTH") return "sixth";
            if (cu === "SEVENTH") return "seventh";
            return state.commission;
          };
          state = {
            commission: mapCommission(lastRowOnOrBefore.commission as string) as Commission,
            basic: Number(lastRowOnOrBefore.basic ?? state.basic),
            gradePay: lastRowOnOrBefore.gradePay ?? state.gradePay,
            total: lastRowOnOrBefore.total ?? state.total,
            level: lastRowOnOrBefore.level ?? state.level,
          };
        }
      } catch {
        // non-fatal: leave timeline unchanged on error
      }
    }
    const promotionDates = (promotions || [])
      .map((p) => parseInputDate(p))
      .filter((d): d is Date => d !== null)
      .sort((a, b) => a.getTime() - b.getTime());
    // Previously tracked pre-applied Rule-26A years; no longer used.

    let state: PayState;

    if (commission === "pay1989") {
      if (!selectedRevised) {
        return {
          error: "Please select a valid 1989 revised scale.",
          result: null as CalculationOutput | null,
        };
      }

      const basic = Number(effectivePay1989Basic);
      if (!Number.isFinite(basic) || basic <= 0 || !pay1989Basics.includes(basic)) {
        return {
          error: "Select a valid 1989 revised basic pay.",
          result: null as CalculationOutput | null,
        };
      }
      state = { commission: "pay1989", basic };
    } else if (commission === "fifth") {
      const basic = Number(effectiveFifthBasic);
      if (!Number.isFinite(basic) || basic <= 0 || !fifthBasics.includes(basic)) {
        return {
          error: "Select a valid Fifth CPC basic pay.",
          result: null as CalculationOutput | null,
        };
      }
      state = { commission: "fifth", basic };
    } else if (commission === "sixth") {
      const basic = Number(sixthBasic);
      const gp = Number(sixthGradePay);
      if (!Number.isFinite(basic) || basic <= 0 || !Number.isFinite(gp) || gp <= 0) {
        return {
          error: "Enter valid Sixth CPC basic and grade pay.",
          result: null as CalculationOutput | null,
        };
      }
      state = { commission: "sixth", basic, gradePay: gp, total: basic + gp };
    } else {
      const basic = Number(effectiveSeventhBasic);
      const steps = seventhData.payMatrix[effectiveSeventhLevel]?.steps ?? [];
      if (!effectiveSeventhLevel || !Number.isFinite(basic) || !steps.includes(basic)) {
        return {
          error: "Select a valid Seventh CPC level and basic pay.",
          result: null as CalculationOutput | null,
        };
      }

      const seventhState: PayState = {
        commission: "seventh",
        basic,
        level: effectiveSeventhLevel,
        total: basic,
      };
      const seventhTimeline: TimelineEntry[] = [
        {
          date: formatDate(join),
          event: "Starting point",
          commission: "SEVENTH",
          basic,
          level: effectiveSeventhLevel,
          total: basic,
        },
      ];

      return {
        error: null,
        result: {
          finalState: seventhState,
          timeline: seventhTimeline,
          transitionText: "No next pay commission is configured after Seventh CPC.",
          orderContexts: buildOrderContextsFromMainTimeline(seventhTimeline),
        },
      };
    }

    let currentPay1989Option = selectedRevised;
    let currentFifthScaleNo = fifthScaleNo;
    const fifthScaleNos = sortScaleIds(Object.keys(fifthTables));
    const sixthGradePaySteps = getSixthGradePaySteps(sixthTables);
    let fifthRevisedOrderApplied = false;

    const startingEvent =
      commission === "pay1989" && selectedRevised
        ? `Starting pay (Scale ${selectedRevised.revisedScale}, revised pay ${extractRangeLabel(selectedRevised.revisedRange)})`
        : commission === "fifth"
          ? `Starting pay (Scale ${currentFifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[currentFifthScaleNo]?.revisedRange)})`
          : commission === "sixth"
            ? `Starting pay (Grade Pay ${state.gradePay ?? 0})`
            : "Starting pay";

    const timeline: TimelineEntry[] = [
      {
        date: formatDate(join),
        event: startingEvent,
        commission: commission === "pay1989" ? "1989" : commission.toUpperCase(),
        basic: state.basic,
        gradePay: state.gradePay,
        total: state.total,
        level: state.level,
      },
    ];

    if (
      (commission === "pay1989" || commission === "fifth") &&
      Boolean(selectedQualificationOption?.advanceIncrement)
    ) {
      const nextBasic =
        commission === "pay1989"
          ? getNextBasic(pay1989Basics, state.basic)
          : getNextBasic(fifthBasics, state.basic);
      state = {
        commission,
        basic: nextBasic,
      };

      timeline.push({
        date: formatDate(join),
        event: selectedQualificationOption?.advanceIncrementEvent ?? "Advance increment as per qualification rule",
        commission: commission === "pay1989" ? "1989" : "FIFTH",
        basic: state.basic,
      });
    }

    if (!transitionDate) {
      return {
        error: null,
        result: {
          finalState: state,
          timeline,
          transitionText: "No next pay commission transition is configured.",
          orderContexts: buildOrderContextsFromMainTimeline(timeline),
        },
      };
    }

    let cursor = new Date(join.getFullYear(), join.getMonth(), join.getDate());

    if (commission === "pay1989") {
      const endExclusive = new Date(Math.min(transitionDate.getTime(), asOf.getTime() + 24 * 60 * 60 * 1000));
          for (const inc of iterateAnniversaryDates(join, cursor, endExclusive)) {
            cursor = inc;
            const acpYear = findAcpMilestone(cursor, acpMilestones, usedAcpYears);

        if (acpYear) {
          let sourceBasics = pay1989Basics;
          const opt = currentPay1989Option;
          if (opt) {
            sourceBasics = getBasicsFromTables<Pay1989Scale>(
              pay1989Tables,
              (table) => String(table?.revisedScale) === opt.revisedScale && table?.revisedRange === opt.revisedRange
            );
          }
          const annualIncremented = getNextBasic(sourceBasics, state.basic);

          state = {
            commission: "pay1989",
            basic: annualIncremented,
          };

          timeline.push({
            date: formatDate(cursor),
            event: "Annual increment",
            commission: "1989",
            basic: state.basic,
          });

          const rule26AIncremented = getNextBasic(sourceBasics, state.basic);
          state = {
            commission: "pay1989",
            basic: rule26AIncremented,
          };

          const currentIdx = pay1989RevisedOptions.findIndex(
            (opt) => opt.key === currentPay1989Option?.key
          );
          const selectionGradeScale = selectedPost?.acpSpecialRule?.selectionGrade?.pay1989RevisedScale;
          const selectionGradeOption = selectionGradeScale
            ? pay1989RevisedOptions.find((opt) => opt.revisedScale === selectionGradeScale)
            : undefined;
          const nextOption = selectionGradeOption ?? (
            currentIdx >= 0 && currentIdx < pay1989RevisedOptions.length - 1
              ? pay1989RevisedOptions[currentIdx + 1]
              : currentPay1989Option
          );

          const targetBasics = nextOption
            ? getBasicsFromTables<Pay1989Scale>(
                pay1989Tables,
                (table) => String(table?.revisedScale) === nextOption.revisedScale && table?.revisedRange === nextOption.revisedRange
              )
            : sourceBasics;
          const movedBasic = targetBasics.find((v) => v >= rule26AIncremented) ?? targetBasics[targetBasics.length - 1] ?? rule26AIncremented;

          currentPay1989Option = nextOption ?? currentPay1989Option;
          usedAcpYears.add(acpYear);

          state = {
            commission: "pay1989",
            basic: movedBasic,
          };

          timeline.push({
            date: formatDate(cursor),
            event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(cursor)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then promotion-post pay scale${currentPay1989Option ? ` to Scale ${currentPay1989Option.revisedScale}, revised pay ${extractRangeLabel(currentPay1989Option.revisedRange)}` : ""})`,
            commission: "1989",
            basic: state.basic,
            noAcpProjection: buildNoAcpProjection(
              "pay1989",
              cursor,
              annualIncremented,
              (b) => getNextBasic(sourceBasics, b),
              (d) => nextIncrementDate(join, d)
            ),
          });
        } else {
          state = {
            commission: "pay1989",
            basic: getNextBasic(pay1989Basics, state.basic),
          };

          timeline.push({
            date: formatDate(cursor),
            event: "Annual increment",
            commission: "1989",
            basic: state.basic,
          });
        }
      }

      if (asOf >= FIFTH_START && isSameDay(transitionDate, FIFTH_START)) {
        if (!selectedRevised) {
          return {
            error: "Please select a valid 1989 revised scale.",
            result: null as CalculationOutput | null,
          };
        }

        const preFixation1989Basic = state.basic;
        const revisedForFixation = currentPay1989Option ?? selectedRevised;

        const fixed = apply1989ToFifthFixation(
          state.basic,
          revisedForFixation.revisedScale,
          revisedForFixation.revisedRange,
          fifthTables
        );
        if (!fixed) {
          return {
            error: "Automatic 1989 to Fifth fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "fifth",
          basic: fixed.basic,
        };

          if (fifthTransitionQualificationFloor) {
          const fifthScaleBasics = getBasicsFromTables(fifthTables, (_table, key) => key === fixed.fifthScaleNo);
          if (fifthScaleBasics.length) {
            const floorTarget = Math.max(fixed.basic, fifthTransitionQualificationFloor);
            state.basic = getFirstBasicAtOrAbove(fifthScaleBasics, floorTarget);
          }
        }

        currentFifthScaleNo = fixed.fifthScaleNo;

        timeline.push({
          date: formatDate(transitionDate),
          event:
            fixed.selectionMode === "map-existing-scale"
              ? `Automatic fixation to Fifth CPC (Scale ${fixed.fifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[fixed.fifthScaleNo]?.revisedRange)}, mapped by revised scale)`
              : fixed.selectionMode === "map-range"
                ? `Automatic fixation to Fifth CPC (Scale ${fixed.fifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[fixed.fifthScaleNo]?.revisedRange)}, mapped by revised range)`
                : `Automatic fixation to Fifth CPC (Scale ${fixed.fifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[fixed.fifthScaleNo]?.revisedRange)}, fallback mapping)`,
          commission: "FIFTH",
          basic: state.basic,
        });

        // For 1989-origin cases, show previous 1989 progression till order date in retro view.
        const hiddenTimeline: TimelineEntry[] = [
          {
            date: formatDate(transitionDate),
            event: "Counterfactual basic if revision not yet granted",
            commission: "1989",
            basic: preFixation1989Basic,
          },
        ];

        let hiddenCursor = new Date(transitionDate.getFullYear(), transitionDate.getMonth(), transitionDate.getDate());
        let hiddenState: PayState = {
          commission: "pay1989",
          basic: preFixation1989Basic,
        };

        {
          const endExclusive = new Date(FIFTH_ORDER_DATE.getTime() + 24 * 60 * 60 * 1000);
          for (const inc of iterateAnniversaryDates(join, hiddenCursor, endExclusive)) {
            hiddenCursor = inc;
            hiddenState = {
              commission: "pay1989",
              basic: getNextBasic(pay1989Basics, hiddenState.basic),
            };

            hiddenTimeline.push({
              date: formatDate(hiddenCursor),
              event: "1989 Pay annual increment",
              commission: "1989",
              basic: hiddenState.basic,
            });
          }
        }

        const fifthProgressionBasics = getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo);

        if (!fifthProgressionBasics.length) {
          return {
            error: "Could not load Fifth progression scale for pre-order increments.",
            result: null as CalculationOutput | null,
          };
        }

        let preOrderDate = new Date(transitionDate.getFullYear(), transitionDate.getMonth(), transitionDate.getDate());
        {
          const endExclusive = new Date(Math.min(FIFTH_ORDER_DATE.getTime(), asOf.getTime()) + 24 * 60 * 60 * 1000);
          for (const inc of iterateAnniversaryDates(join, preOrderDate, endExclusive)) {
            preOrderDate = inc;
            const acpYear = findAcpMilestone(preOrderDate, acpMilestones, usedAcpYears);

            if (acpYear) {
              const annualIncremented = getNextBasic(
                getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                state.basic
              );

              state = {
                commission: "fifth",
                basic: annualIncremented,
              };

              timeline.push({
                date: formatDate(preOrderDate),
                event: "Annual increment (pre-order)",
                commission: "FIFTH",
                basic: state.basic,
              });

              const projectionScaleNo = currentFifthScaleNo;
              const acpResult = applyAcpTransition(state, preOrderDate, {
                currentFifthScaleNo,
                fifthTables,
                fifthScaleNos,
                acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
              });
              state = acpResult.state;
              if (acpResult.currentFifthScaleNo) currentFifthScaleNo = acpResult.currentFifthScaleNo;
              usedAcpYears.add(acpYear);

              timeline.push({
                date: formatDate(preOrderDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(preOrderDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then promotion-post pay scale to Scale ${currentFifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[currentFifthScaleNo]?.revisedRange)})`,
                commission: "FIFTH",
                basic: state.basic,
                noAcpProjection: buildNoAcpProjection(
                  "fifth",
                  preOrderDate,
                  annualIncremented,
                  (b) =>
                    getNextBasic(
                      getBasicsFromTables(fifthTables, (_table, key) => key === projectionScaleNo),
                      b
                    ),
                  (d) => nextIncrementDate(join, d)
                ),
              });
            } else {
                state = {
                commission: "fifth",
                basic: getNextBasic(
                  getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                  state.basic
                ),
              };

              timeline.push({
                date: formatDate(preOrderDate),
                event: "Annual increment (pre-order)",
                commission: "FIFTH",
                basic: state.basic,
              });
            }
          }
        }

        if (FIFTH_ORDER_DATE <= asOf) {
          timeline.push({
            date: formatDate(FIFTH_ORDER_DATE),
            event: "Order issued and pay drawn under Fifth CPC",
            commission: "FIFTH",
            basic: state.basic,
          });
        }

        let runningDate = new Date(FIFTH_ORDER_DATE.getFullYear(), FIFTH_ORDER_DATE.getMonth(), FIFTH_ORDER_DATE.getDate());
        const noRevisedSeedDate = new Date(runningDate.getFullYear(), runningDate.getMonth(), runningDate.getDate());
        const noRevisedSeedState: PayState = {
          commission: "fifth",
          basic: state.basic,
        };
        const noRevisedSeedScaleNo = currentFifthScaleNo;
        const noRevisedUsedAcpYears = new Set<number>(usedAcpYears);

        {
          const fifthRevisedScaleNo = getFifthRevisedScaleNo(selectedPost, currentFifthScaleNo, fifthTables);
          const revisedOrderResult = applyFifthRevisedOrderIfEligible({
            currentDate: runningDate,
            cutoffDate: SIXTH_START,
            state,
            currentFifthScaleNo,
            fifthRevisedScaleNo,
            alreadyApplied: fifthRevisedOrderApplied,
            fifthTables,
          });

          runningDate = revisedOrderResult.currentDate;
          state = revisedOrderResult.state;
          currentFifthScaleNo = revisedOrderResult.currentFifthScaleNo;
          fifthRevisedOrderApplied = revisedOrderResult.applied;
          if (revisedOrderResult.timelineEntry) {
            timeline.push(revisedOrderResult.timelineEntry);
          }
        }

        {
          const endExclusive = new Date(Math.min(SIXTH_START.getTime(), asOf.getTime()) + 24 * 60 * 60 * 1000);
          for (const inc of iterateAnniversaryDates(join, runningDate, endExclusive)) {
            runningDate = inc;
            const acpYear = findAcpMilestone(runningDate, acpMilestones, usedAcpYears);

            if (acpYear) {
              const annualIncremented = getNextBasic(
                getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                state.basic
              );

              state = {
                commission: "fifth",
                basic: annualIncremented,
              };

              timeline.push({
                date: formatDate(runningDate),
                event: "Annual increment",
                commission: "FIFTH",
                basic: state.basic,
              });

              const projectionScaleNo = currentFifthScaleNo;
              const acpResult = applyAcpTransition(state, runningDate, {
                currentFifthScaleNo,
                fifthTables,
                fifthScaleNos,
                acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
              });
              state = acpResult.state;
              if (acpResult.currentFifthScaleNo) currentFifthScaleNo = acpResult.currentFifthScaleNo;
              usedAcpYears.add(acpYear);

              timeline.push({
                date: formatDate(runningDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(runningDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then promotion-post pay scale to Scale ${currentFifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[currentFifthScaleNo]?.revisedRange)})`,
                commission: "FIFTH",
                basic: state.basic,
                noAcpProjection: buildNoAcpProjection(
                  "fifth",
                  runningDate,
                  annualIncremented,
                  (b) =>
                    getNextBasic(
                      getBasicsFromTables(fifthTables, (_table, key) => key === projectionScaleNo),
                      b
                    ),
                  (d) => nextIncrementDate(join, d)
                ),
              });
            } else {
              state = {
                commission: "fifth",
                basic: getNextBasic(
                  getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                  state.basic
                ),
              };

              timeline.push({
                date: formatDate(runningDate),
                event: "Annual increment",
                commission: "FIFTH",
                basic: state.basic,
              });
            }
          }
        }

        const fifthAcpRetroEnd = asOf < ACP_102030_ORDER_DATE_2001 ? asOf : ACP_102030_ORDER_DATE_2001;
        const fifthAcpRetroTimeline: TimelineEntry[] = [];
        let fifthCounterfactualAtSep2006: { basic: number; scaleNo: string } | null = null;

        if (fifthAcpRetroEnd >= ACP_102030_WINDOW_START) {
          let retroDate = new Date(
            noRevisedSeedDate.getFullYear(),
            noRevisedSeedDate.getMonth(),
            noRevisedSeedDate.getDate()
          );
          let retroState: PayState = {
            commission: "fifth",
            basic: noRevisedSeedState.basic,
          };
          let retroScaleNo = noRevisedSeedScaleNo;
          const retroUsedAcpYears = new Set<number>(noRevisedUsedAcpYears);

          {
            const endExclusive = new Date(ACP_102030_WINDOW_START.getTime() + 24 * 60 * 60 * 1000);
            for (const inc of iterateAnniversaryDates(join, retroDate, endExclusive)) {
              retroDate = inc;
              const acpYear = findAcpMilestone(retroDate, acpMilestones, retroUsedAcpYears);

              if (acpYear) {
                const annualIncremented = getNextBasic(
                  getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                  retroState.basic
                );
                retroState = {
                  commission: "fifth",
                  basic: annualIncremented,
                };

                const acpResult = applyAcpTransition(retroState, retroDate, {
                  currentFifthScaleNo: retroScaleNo,
                  fifthTables,
                  fifthScaleNos,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                retroState = acpResult.state;
                if (acpResult.currentFifthScaleNo) retroScaleNo = acpResult.currentFifthScaleNo;
                retroUsedAcpYears.add(acpYear);
              } else {
                retroState = {
                  commission: "fifth",
                  basic: getNextBasic(
                    getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                    retroState.basic
                  ),
                };
              }
            }
          }

          fifthAcpRetroTimeline.push({
            date: formatDate(ACP_102030_WINDOW_START),
            event: "Carry forward from previous unrevised Fifth pay",
            commission: "FIFTH",
            basic: retroState.basic,
          });

          {
            const endExclusive = new Date(fifthAcpRetroEnd.getTime() + 24 * 60 * 60 * 1000);
            for (const inc of iterateAnniversaryDates(join, retroDate, endExclusive)) {
              retroDate = inc;
              const acpYear = findAcpMilestone(retroDate, acpMilestones, retroUsedAcpYears);

              if (acpYear) {
                const annualIncremented = getNextBasic(
                  getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                  retroState.basic
                );

                retroState = {
                  commission: "fifth",
                  basic: annualIncremented,
                };

                fifthAcpRetroTimeline.push({
                  date: formatDate(retroDate),
                  event: "Annual increment",
                  commission: "FIFTH",
                  basic: retroState.basic,
                });

                const acpResult = applyAcpTransition(retroState, retroDate, {
                  currentFifthScaleNo: retroScaleNo,
                  fifthTables,
                  fifthScaleNos,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                retroState = acpResult.state;
                if (acpResult.currentFifthScaleNo) retroScaleNo = acpResult.currentFifthScaleNo;
                retroUsedAcpYears.add(acpYear);

                fifthAcpRetroTimeline.push({
                  date: formatDate(retroDate),
                  event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(retroDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then promotion-post pay scale to Scale ${retroScaleNo}, revised pay ${extractRangeLabel(fifthTables[retroScaleNo]?.revisedRange)})`,
                  commission: "FIFTH",
                  basic: retroState.basic,
                });
              } else {
                retroState = {
                  commission: "fifth",
                  basic: getNextBasic(
                    getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                    retroState.basic
                  ),
                };

                fifthAcpRetroTimeline.push({
                  date: formatDate(retroDate),
                  event: "Annual increment",
                  commission: "FIFTH",
                  basic: retroState.basic,
                });
              }
            }
          }

          // Continue the same counterfactual Fifth progression up to 01-09-2006
          // so Old Sixth retro fixation starts from the correct carried basic.
          {
            const endExclusive = new Date(SIXTH_RETRO_START.getTime() + 24 * 60 * 60 * 1000);
            for (const inc of iterateAnniversaryDates(join, retroDate, endExclusive)) {
              retroDate = inc;
              const acpYear = findAcpMilestone(retroDate, acpMilestones, retroUsedAcpYears);

              if (acpYear) {
                const annualIncremented = getNextBasic(
                  getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                  retroState.basic
                );

                retroState = {
                  commission: "fifth",
                  basic: annualIncremented,
                };

                const acpResult = applyAcpTransition(retroState, retroDate, {
                  currentFifthScaleNo: retroScaleNo,
                  fifthTables,
                  fifthScaleNos,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                retroState = acpResult.state;
                if (acpResult.currentFifthScaleNo) retroScaleNo = acpResult.currentFifthScaleNo;
                retroUsedAcpYears.add(acpYear);
              } else {
                retroState = {
                  commission: "fifth",
                  basic: getNextBasic(
                    getBasicsFromTables(fifthTables, (_table, key) => key === retroScaleNo),
                    retroState.basic
                  ),
                };
              }
            }
          }

          fifthCounterfactualAtSep2006 = {
            basic: retroState.basic,
            scaleNo: retroScaleNo,
          };
        }

        if (asOf < SIXTH_START) {
          return {
            error: null,
            result: {
              finalState: state,
              timeline,
              transitionDate: asOf,
              transitionText:
                "For 1989 cases, pay is calculated in the main table across Fifth, Sixth and Seventh progression automatically.",
              orderContexts: ORDER_RULES.retrospectiveContexts
                .map((ctx) => ({
                  id: ctx.id,
                  title: ctx.title,
                  revisionEffectiveDate: ctx.revisionEffectiveDate,
                  orderDate: ctx.orderDate,
                  timeline:
                    ctx.timelineSource === "pay1989-pre-fifth-order"
                      ? hiddenTimeline
                      : ctx.timelineSource === "fifth-pre-acp-order"
                        ? fifthAcpRetroTimeline
                        : [],
                }))
                .filter((ctx) => ctx.timeline.length > 0),
            },
          };
        }

        const fixedToSixth = applyFifthToSixthFixation(
          state.basic,
          currentFifthScaleNo,
          fifthTables,
          sixthTables,
          effectiveSixthTableOverride || undefined
        );

        if (!fixedToSixth) {
          return {
            error: "Automatic Fifth to Sixth fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        const fixedToSixthForOldRetro = fifthCounterfactualAtSep2006
          ? applyFifthToSixthFixation(
              fifthCounterfactualAtSep2006.basic,
              fifthCounterfactualAtSep2006.scaleNo,
              fifthTables,
              sixthTables,
              effectiveSixthTableOverride || undefined
            ) ?? fixedToSixth
          : fixedToSixth;

        // NEW: Fifth-only retro timeline up to 12-09-2008 (old Sixth order)
        const fifthOnlyRetroEnd = asOf < SIXTH_ORDER_DATE_OLD ? asOf : SIXTH_ORDER_DATE_OLD;
        const fifthOnlyRetroTimeline: TimelineEntry[] = [];

        if (asOf >= SIXTH_START) {
          let fifthOnlyDate = new Date(SIXTH_START.getFullYear(), SIXTH_START.getMonth(), SIXTH_START.getDate());
          let fifthOnlyState = state;
          const fifthOnlyUsedAcpYears = new Set<number>();

          {
            const endExclusive = new Date(fifthOnlyRetroEnd.getTime() + 24 * 60 * 60 * 1000);
            for (const incDate of iterateAnniversaryDates(join, fifthOnlyDate, endExclusive)) {
              fifthOnlyDate = incDate;
              const acpYear = findAcpMilestone(fifthOnlyDate, acpMilestones, fifthOnlyUsedAcpYears);

              if (acpYear) {
                const acpResult = applyAcpTransition(fifthOnlyState, fifthOnlyDate, {
                  currentFifthScaleNo,
                  fifthTables,
                  fifthScaleNos,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                fifthOnlyState = acpResult.state;
                fifthOnlyUsedAcpYears.add(acpYear);

                fifthOnlyRetroTimeline.push({
                  date: formatDate(fifthOnlyDate),
                  event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(fifthOnlyDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)}`,
                  commission: "FIFTH",
                  basic: fifthOnlyState.basic,
                });
              } else {
                fifthOnlyState = {
                  commission: "fifth",
                  basic: getNextBasic(
                    getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                    fifthOnlyState.basic
                  ),
                };

                fifthOnlyRetroTimeline.push({
                  date: formatDate(fifthOnlyDate),
                  event: "Annual increment",
                  commission: "FIFTH",
                  basic: fifthOnlyState.basic,
                });
              }
            }
          }
        }

        // OLD progression for retro box: Sixth only from 01-09-2006 to 06-04-2013
        const sixthRetroEnd = asOf < SIXTH_CURRENT_RETRO_END ? asOf : SIXTH_CURRENT_RETRO_END;
        const sixthHiddenTimeline: TimelineEntry[] = [];

        // Add Sixth progression entries from 01-09-2006 to 06-04-2013
        let sixthHiddenDate = new Date(
          SIXTH_RETRO_START.getFullYear(),
          SIXTH_RETRO_START.getMonth(),
          SIXTH_RETRO_START.getDate()
        );
        let sixthHiddenState: PayState = {
          commission: "sixth",
          basic: fixedToSixthForOldRetro.basic,
          gradePay: fixedToSixthForOldRetro.gradePay,
          total: fixedToSixthForOldRetro.total,
        };
        const sixthHiddenUsedAcpYears = new Set<number>();
        const sixthHiddenFirstEligible = getJulyIncrementEligibilityDate(SIXTH_RETRO_START);
        let sixthHiddenFirstDone = false;

        if (asOf >= SIXTH_RETRO_START) {
          sixthHiddenTimeline.push({
            date: formatDate(SIXTH_RETRO_START),
            event: "Old Sixth pay fixation (01-09-2006)",
            commission: "SIXTH",
            basic: sixthHiddenState.basic,
            gradePay: sixthHiddenState.gradePay,
            total: sixthHiddenState.total,
          });

          // Add 2006 increment if it falls within retro end
          const firstIncDate = nextIncrementDate(join, SIXTH_RETRO_START);
          if (firstIncDate <= sixthRetroEnd && firstIncDate > SIXTH_RETRO_START) {
            const firstIncBasic = applySixthIncrement(sixthHiddenState.basic, sixthHiddenState.gradePay ?? 0);
            sixthHiddenTimeline.push({
              date: formatDate(firstIncDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: firstIncBasic,
              gradePay: sixthHiddenState.gradePay,
              total: firstIncBasic + (sixthHiddenState.gradePay ?? 0),
            });
            sixthHiddenDate = firstIncDate;
            sixthHiddenState = {
              commission: "sixth",
              basic: firstIncBasic,
              gradePay: sixthHiddenState.gradePay,
              total: firstIncBasic + (sixthHiddenState.gradePay ?? 0),
            };
          }

          while (sixthHiddenDate < sixthRetroEnd) {
            const annualIncDate = sixthHiddenFirstDone
              ? nextIncrementDate(JULY_1_ANCHOR, sixthHiddenDate)
              : sixthHiddenFirstEligible > sixthHiddenDate
                ? sixthHiddenFirstEligible
                : nextIncrementDate(JULY_1_ANCHOR, sixthHiddenDate);

            const nextAcp = acpMilestones
              .filter((m) => !sixthHiddenUsedAcpYears.has(m.years) && m.date > sixthHiddenDate)
              .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

            const nextPromotion = promotionDates
              .filter((d) => d > sixthHiddenDate)
              .sort((a, b) => a.getTime() - b.getTime())[0];

            let eventDate = nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;
            if (nextPromotion && nextPromotion < eventDate) eventDate = nextPromotion;

            if (eventDate > sixthRetroEnd) break;

            sixthHiddenDate = eventDate;
            const gp = sixthHiddenState.gradePay ?? 0;

            // Promotion handling: on promotion date, grant next grade-pay and skip the next ACP
            const isPromotion = nextPromotion && isSameDay(sixthHiddenDate, nextPromotion);
            if (isPromotion) {
              const promoResult = applySixthPromotion(
                sixthHiddenState,
                sixthHiddenDate,
                gp,
                sixthGradePaySteps,
                acpMilestones,
                sixthHiddenUsedAcpYears,
                sixthHiddenTimeline,
                annualIncDate,
                sixthHiddenFirstDone
              );
              sixthHiddenState = promoResult.state;
              sixthHiddenFirstDone = promoResult.firstDone;
              continue;
            }

            const acpYear = findAcpMilestone(sixthHiddenDate, acpMilestones, sixthHiddenUsedAcpYears);

            if (acpYear) {
              const acpResult = applyAcpTransition(sixthHiddenState, sixthHiddenDate, {
                currentGradePay: gp,
                sixthGradePaySteps,
                forceLegacyMapping: false,
                acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
              });
              sixthHiddenState = acpResult.state;
              sixthHiddenUsedAcpYears.add(acpYear);

              sixthHiddenTimeline.push({
                date: formatDate(sixthHiddenDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(sixthHiddenDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then next grade pay to ${sixthHiddenState.gradePay ?? gp})`,
                commission: "SIXTH",
                basic: sixthHiddenState.basic,
                gradePay: sixthHiddenState.gradePay,
                total: sixthHiddenState.total,
              });
            } else {
              const nextBasic = applySixthIncrement(sixthHiddenState.basic, gp);
              sixthHiddenState = {
                commission: "sixth",
                basic: nextBasic,
                gradePay: gp,
                total: nextBasic + gp,
              };

              sixthHiddenTimeline.push({
                date: formatDate(sixthHiddenDate),
                event: "Annual increment (3%)",
                commission: "SIXTH",
                basic: sixthHiddenState.basic,
                gradePay: sixthHiddenState.gradePay,
                total: sixthHiddenState.total,
              });
            }

            if (isSameDay(sixthHiddenDate, annualIncDate) || sixthHiddenDate > annualIncDate) {
              sixthHiddenFirstDone = true;
            }
          }
        }

        // NEW Sixth fixation for main table (01-01-2006, revised GP)
        const revisedSixthGp = getMainTableRevisedCurrentGp(
          SIXTH_START,
          fixedToSixth.gradePay,
          selectedPost?.acpSpecialRule ?? null
        );

        state = {
          commission: "sixth",
          basic: fixedToSixth.basic,
          gradePay: revisedSixthGp,
          total: fixedToSixth.basic + revisedSixthGp,
        };

        const legacySixthAcpMilestones = computeAcpMilestones(join);
        const legacyUsedAcpYears = new Set<number>();
        const legacySixthTimeline: TimelineEntry[] = [
          {
            date: formatDate(SIXTH_START),
            event: `Sixth pay progression till ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)}`,
            commission: "SIXTH",
            basic: fixedToSixth.basic,
            gradePay: fixedToSixth.gradePay,
            total: fixedToSixth.total,
          },
        ];

        let legacySixthDate = new Date(SIXTH_START.getFullYear(), SIXTH_START.getMonth(), SIXTH_START.getDate());
        let legacySixthState: PayState = {
          commission: "sixth",
          basic: fixedToSixth.basic,
          gradePay: fixedToSixth.gradePay,
          total: fixedToSixth.total,
        };
        const legacyFirstEligible = getJulyIncrementEligibilityDate(SIXTH_START);
        let legacyFirstDone = false;

        while (legacySixthDate < MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE) {
          const annualIncDate = legacyFirstDone
            ? nextIncrementDate(JULY_1_ANCHOR, legacySixthDate)
            : legacyFirstEligible > legacySixthDate
              ? legacyFirstEligible
              : nextIncrementDate(JULY_1_ANCHOR, legacySixthDate);

          const nextLegacyAcp = legacySixthAcpMilestones
            .filter((m) => !legacyUsedAcpYears.has(m.years) && m.date > legacySixthDate)
            .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

          const nextPromotion = promotionDates
            .filter((d) => d > legacySixthDate)
            .sort((a, b) => a.getTime() - b.getTime())[0];

          let eventDate = nextLegacyAcp && nextLegacyAcp.date <= annualIncDate ? nextLegacyAcp.date : annualIncDate;
          if (nextPromotion && nextPromotion < eventDate) eventDate = nextPromotion;

          if (eventDate > MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE) break;

          legacySixthDate = eventDate;
          const gp = legacySixthState.gradePay ?? 0;

          const isPromotion = nextPromotion && isSameDay(legacySixthDate, nextPromotion);
          if (isPromotion) {
            const promoResult = applySixthPromotion(
              legacySixthState,
              legacySixthDate,
              gp,
              sixthGradePaySteps,
              legacySixthAcpMilestones,
              legacyUsedAcpYears,
              legacySixthTimeline,
              annualIncDate,
              legacyFirstDone
            );
            legacySixthState = promoResult.state;
            legacyFirstDone = promoResult.firstDone;
            continue;
          }

          const acpYear = findAcpMilestone(legacySixthDate, legacySixthAcpMilestones, legacyUsedAcpYears);

          if (acpYear) {
            const noAcpFirst = applySixthIncrement(legacySixthState.basic, gp);
            const acpResult = applyAcpTransition(legacySixthState, legacySixthDate, {
              currentGradePay: gp,
              sixthGradePaySteps,
              forceLegacyMapping: true,
              acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
            });
            legacySixthState = acpResult.state;
            legacyUsedAcpYears.add(acpYear);

            legacySixthTimeline.push({
              date: formatDate(legacySixthDate),
              event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(legacySixthDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then next grade pay to ${legacySixthState.gradePay ?? gp})`,
              commission: "SIXTH",
              basic: legacySixthState.basic,
              gradePay: legacySixthState.gradePay,
              total: legacySixthState.total,
              noAcpProjection: buildNoAcpProjection(
                "sixth",
                legacySixthDate,
                noAcpFirst,
                (b) => applySixthIncrement(b, gp),
                (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                { gradePay: gp }
              ),
            });
          } else {
            const nextBasic = applySixthIncrement(legacySixthState.basic, gp);
            legacySixthState = {
              commission: "sixth",
              basic: nextBasic,
              gradePay: gp,
              total: nextBasic + gp,
            };

            legacySixthTimeline.push({
              date: formatDate(legacySixthDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: legacySixthState.basic,
              gradePay: legacySixthState.gradePay,
              total: legacySixthState.total,
            });
          }

          if (isSameDay(legacySixthDate, annualIncDate) || legacySixthDate > annualIncDate) {
            legacyFirstDone = true;
          }
        }

        timeline.push({
          date: formatDate(SIXTH_START),
          event:
            fixedToSixth.selectionMode === "manual-table"
              ? `Automatic fixation to Sixth CPC (Table ${fixedToSixth.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixedToSixth.tableNo]?.revisedRange)}, chosen from rules options)`
              : fixedToSixth.selectionMode === "auto-lowest-gp" && fixedToSixth.candidateCount > 1
                ? `Automatic fixation to Sixth CPC (Table ${fixedToSixth.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixedToSixth.tableNo]?.revisedRange)}, auto-picked from ${fixedToSixth.candidateCount} valid tables)`
                : `Automatic fixation to Sixth CPC (Table ${fixedToSixth.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixedToSixth.tableNo]?.revisedRange)})`,
          commission: "SIXTH",
          basic: fixedToSixth.basic,
          gradePay: revisedSixthGp,
          total: fixedToSixth.basic + revisedSixthGp,
        });

        runningDate = new Date(SIXTH_START.getFullYear(), SIXTH_START.getMonth(), SIXTH_START.getDate());
        const sixthFirstEligible = getJulyIncrementEligibilityDate(SIXTH_START);
        let sixthFirstDone = false;
        let sixthGpRevisionApplied = runningDate >= MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE;

        while (runningDate < SEVENTH_START && runningDate < asOf) {
          const annualIncDate = sixthFirstDone
            ? nextIncrementDate(JULY_1_ANCHOR, runningDate)
            : sixthFirstEligible > runningDate
              ? sixthFirstEligible
              : nextIncrementDate(JULY_1_ANCHOR, runningDate);

          const nextAcp = acpMilestones
            .filter((m) => !usedAcpYears.has(m.years) && m.date > runningDate)
            .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

          const nextPromotion = promotionDates
            .filter((d) => d > runningDate)
            .sort((a, b) => a.getTime() - b.getTime())[0];

          // Prefer ACP when it coincides with the annual increment date so that
          // ACP is processed instead of giving the annual increment first.
          let incDate = nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;
          if (nextPromotion && nextPromotion < incDate) incDate = nextPromotion;

          const gpRevisionDate =
            !sixthGpRevisionApplied &&
            runningDate < MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE &&
            MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE < SEVENTH_START &&
            MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE <= asOf
              ? MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE
              : null;

          if (gpRevisionDate && gpRevisionDate <= incDate) {
            runningDate = new Date(
              gpRevisionDate.getFullYear(),
              gpRevisionDate.getMonth(),
              gpRevisionDate.getDate()
            );

            // If the GP revision date equals the chosen event date and that
            // event is the annual increment (not an ACP or promotion), give
            // the annual increment first.
            const isSameAsInc = gpRevisionDate.getTime() === incDate.getTime();
            const isAnnualIncEvent = isSameAsInc && isSameDay(incDate, annualIncDate) && !(nextAcp && isSameDay(nextAcp.date, incDate));

            if (isAnnualIncEvent) {
              const incrementedBasic = applySixthIncrement(state.basic, state.gradePay ?? 0);
              timeline.push({
                date: formatDate(runningDate),
                event: "Annual increment (3%)",
                commission: "SIXTH",
                basic: incrementedBasic,
                gradePay: state.gradePay,
                total: incrementedBasic + (state.gradePay ?? 0),
              });
              state = {
                ...state,
                basic: incrementedBasic,
                total: incrementedBasic + (state.gradePay ?? 0),
              };
            }

            // Now apply GP revision.
            const currentGp = state.gradePay ?? 0;
            const revisedGp = getMainTableRevisedCurrentGp(runningDate, currentGp, selectedPost?.acpSpecialRule ?? null);

            if (revisedGp !== currentGp) {
              state = {
                commission: "sixth",
                basic: state.basic,
                gradePay: revisedGp,
                total: state.basic + revisedGp,
              };
              timeline.push({
                date: formatDate(runningDate),
                event: `Grade Pay revised as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
                commission: "SIXTH",
                basic: state.basic,
                gradePay: state.gradePay,
                total: state.total,
              });
            }
            sixthGpRevisionApplied = true;

            // After revision: if there is no scheduled ACP on this date but
            // the 2013 amendment requires a further ACP target for the
            // revised GP, apply that target. If we already applied the
            // annual increment above, do NOT apply Rule 26A again; simply
            // set the grade pay to the ACP target.
            const acpAtRevision = findAcpMilestone(runningDate, acpMilestones, usedAcpYears);
            const revisedGpNow = state.gradePay ?? 0;
            const mapping = ACP_AMENDMENT_2013_TRANSITION_MAP[revisedGpNow];

            if (!acpAtRevision && mapping !== undefined) {
              if (isAnnualIncEvent) {
                // annual increment already applied — do not apply Rule 26A
                // again; directly set the target grade pay.
                state = {
                  ...state,
                  gradePay: mapping,
                  total: state.basic + mapping,
                };
              } else {
                const acpResult = applyAcpTransition(state, runningDate, {
                  currentGradePay: revisedGpNow,
                  sixthGradePaySteps,
                  forceLegacyMapping: false,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                state = acpResult.state;
              }

              timeline.push({
                date: formatDate(runningDate),
                event: `ACP derived from revised GP as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
                commission: "SIXTH",
                basic: state.basic,
                gradePay: state.gradePay,
                total: state.total,
              });

              // We've processed the events for this date; skip further
              // processing so no duplicate increment occurs.
              continue;
            }

            if (gpRevisionDate < incDate) {
              continue;
            }
          }

          if (incDate >= SEVENTH_START || incDate > asOf) break;

          runningDate = incDate;
          const annualFirst = isSameDay(runningDate, annualIncDate);
          if (annualFirst) {
            const incrementedBasic = applySixthIncrement(state.basic, state.gradePay ?? 0);
            timeline.push({
              date: formatDate(runningDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: incrementedBasic,
              gradePay: state.gradePay,
              total: incrementedBasic + (state.gradePay ?? 0),
            });
            state = {
              ...state,
              basic: incrementedBasic,
              total: incrementedBasic + (state.gradePay ?? 0),
            };
          }
          const gp = state.gradePay ?? 0;

          // Promotion handling: if this event is a promotion, apply next GP and skip next ACP
          const isPromotion = nextPromotion && isSameDay(runningDate, nextPromotion);
          if (isPromotion) {
            const promoResult = applySixthPromotion(
              state,
              runningDate,
              gp,
              sixthGradePaySteps,
              acpMilestones,
              usedAcpYears,
              timeline,
              annualIncDate,
              sixthFirstDone,
              annualFirst
            );
            state = promoResult.state;
            sixthFirstDone = promoResult.firstDone;
            continue;
          }

          const acpYear = findAcpMilestone(runningDate, acpMilestones, usedAcpYears);

          if (acpYear) {
            const noAcpFirst = applySixthIncrement(state.basic, gp);
            const acpResult = applyAcpTransition(state, runningDate, {
              currentGradePay: gp,
              sixthGradePaySteps,
              forceLegacyMapping: false,
              acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
            });
            state = acpResult.state;
            usedAcpYears.add(acpYear);

            timeline.push({
              date: formatDate(runningDate),
              event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(runningDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then next grade pay to ${state.gradePay ?? gp})`,
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
              noAcpProjection: buildNoAcpProjection(
                "sixth",
                runningDate,
                noAcpFirst,
                (b) => applySixthIncrement(b, gp),
                (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                { gradePay: gp }
              ),
            });
          } else if (!annualFirst) {
            const nextBasic = applySixthIncrement(state.basic, gp);
            state = {
              ...state,
              basic: nextBasic,
              gradePay: gp,
              total: nextBasic + gp,
            };

            timeline.push({
              date: formatDate(runningDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
            });
          }

          if (isSameDay(runningDate, annualIncDate) || runningDate > annualIncDate) {
            sixthFirstDone = true;
          }
        }

        if (asOf < SEVENTH_START) {
          return {
            error: null,
            result: {
              finalState: state,
              timeline,
              transitionDate: asOf,
              transitionText:
                "For 1989 cases, pay is calculated in the main table across Fifth, Sixth and Seventh progression automatically.",
              orderContexts: ORDER_RULES.retrospectiveContexts
                .map((ctx) => ({
                  id: ctx.id,
                  title: ctx.title,
                  revisionEffectiveDate: ctx.revisionEffectiveDate,
                  orderDate: ctx.orderDate,
                  timeline:
                    ctx.timelineSource === "pay1989-pre-fifth-order"
                      ? hiddenTimeline
                      : ctx.timelineSource === "fifth-pre-acp-order"
                        ? fifthAcpRetroTimeline
                      : ctx.timelineSource === "fifth-pre-sixth-order-old"
                        ? fifthOnlyRetroTimeline
                        : ctx.timelineSource === "fifth-pre-sixth-order"
                            ? sixthHiddenTimeline
                            : ctx.id === "sixth-retrospective"
                              ? (() => {
                                  const prev = (fifthOnlyRetroTimeline ?? []).filter((r) => {
                                    const rd = parseDisplayDate(r.date);
                                    return !!rd && rd < ctx.revisionEffectiveDate;
                                  }).at(-1);
                                  if (prev) {
                                    const prevDate = parseDisplayDate(prev.date) as Date;
                                      const clonedDate = cloneDateToYear(prevDate, ctx.revisionEffectiveDate.getFullYear());
                                      const cloned: TimelineEntry = { ...prev, date: formatDate(clonedDate) };
                                    return [cloned, ...sixthHiddenTimeline];
                                  }
                                  return sixthHiddenTimeline;
                                })()
                              : [],
                }))
                .filter((ctx) => ctx.timeline.length > 0),
            },
          };
        }

        const seventhRetroEnd = asOf < SEVENTH_ORDER_DATE ? asOf : SEVENTH_ORDER_DATE;
        const seventhHiddenTimeline: TimelineEntry[] = [
          {
            date: formatDate(SEVENTH_START),
            event: "Counterfactual Sixth pay if Seventh revision not yet granted",
            commission: "SIXTH",
            basic: state.basic,
            gradePay: state.gradePay,
            total: state.total,
          },
        ];

        let seventhHiddenDate = new Date(SEVENTH_START.getFullYear(), SEVENTH_START.getMonth(), SEVENTH_START.getDate());
        let seventhHiddenState: PayState = {
          commission: "sixth",
          basic: state.basic,
          gradePay: state.gradePay,
          total: state.total,
        };
        const seventhHiddenFirstEligible = getJulyIncrementEligibilityDate(SEVENTH_START);
        let seventhHiddenFirstDone = false;

        while (seventhHiddenDate < seventhRetroEnd) {
          const annualIncDate = seventhHiddenFirstDone
            ? nextIncrementDate(JULY_1_ANCHOR, seventhHiddenDate)
            : seventhHiddenFirstEligible > seventhHiddenDate
              ? seventhHiddenFirstEligible
              : nextIncrementDate(JULY_1_ANCHOR, seventhHiddenDate);

          if (annualIncDate > seventhRetroEnd) break;

          seventhHiddenDate = annualIncDate;
          const gp = seventhHiddenState.gradePay ?? 0;
          const nextBasic = applySixthIncrement(seventhHiddenState.basic, gp);
          seventhHiddenState = {
            commission: "sixth",
            basic: nextBasic,
            gradePay: gp,
            total: nextBasic + gp,
          };

          seventhHiddenTimeline.push({
            date: formatDate(seventhHiddenDate),
            event: "Sixth Pay annual increment (3%)",
            commission: "SIXTH",
            basic: seventhHiddenState.basic,
            gradePay: seventhHiddenState.gradePay,
            total: seventhHiddenState.total,
          });

          if (isSameDay(seventhHiddenDate, annualIncDate) || seventhHiddenDate > annualIncDate) {
            seventhHiddenFirstDone = true;
          }
        }

        const fixedToSeventh = applySixthToSeventhFixation(
          state.basic,
          state.gradePay ?? 0,
          seventhData,
          selectedPost?.seventh?.level
        );
        if (!fixedToSeventh) {
          return {
            error: "Automatic Sixth to Seventh fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "seventh",
          basic: fixedToSeventh.basic,
          level: fixedToSeventh.level,
          total: fixedToSeventh.total,
        };

        timeline.push({
          date: formatDate(SEVENTH_START),
          event: `Automatic fixation to Seventh CPC (${fixedToSeventh.level}, revised pay ${extractRangeLabel((seventhData?.payMatrix?.[fixedToSeventh.level]?.steps ?? []).join("-"))})`,
          commission: "SEVENTH",
          basic: state.basic,
          total: state.total,
          level: state.level,
        });

        {
          let seventhDate = new Date(SEVENTH_START.getFullYear(), SEVENTH_START.getMonth(), SEVENTH_START.getDate());
          const firstEligible = getJulyIncrementEligibilityDate(SEVENTH_START);
          let firstDone = false;

          while (seventhDate < asOf) {
            const annualIncDate = firstDone
              ? nextIncrementDate(JULY_1_ANCHOR, seventhDate)
              : firstEligible > seventhDate
                ? firstEligible
                : nextIncrementDate(JULY_1_ANCHOR, seventhDate);

            const nextAcp = acpMilestones
              .filter((m) => !usedAcpYears.has(m.years) && m.date > seventhDate)
              .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

            const eventDate =
              nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;

            if (eventDate > asOf) break;

            if (!macpApplied && eventDate >= macpEffectiveDate) {
              applyMacpIfNeeded(macpEffectiveDate);
              macpApplied = true;
            }

            seventhDate = eventDate;
            const annualFirst = isSameDay(seventhDate, annualIncDate);
            if (annualFirst) {
              const nextBasic = applySeventhIncrement(state.basic, state.level ?? "", seventhData);
              state = {
                commission: "seventh",
                basic: nextBasic,
                level: state.level,
                total: nextBasic,
              };

              timeline.push({
                date: formatDate(seventhDate),
                event: "Annual increment (next cell in level)",
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
              });
            }
            const level = state.level;
            if (!level) break;

            const acpYear = findAcpMilestone(seventhDate, acpMilestones, usedAcpYears);
            if (acpYear) {
              const noAcpFirst = applySeventhIncrement(state.basic, level, seventhData);
              state = applySeventhAcpTransition(state, level, seventhData);
              usedAcpYears.add(acpYear);

              timeline.push({
                date: formatDate(seventhDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(seventhDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (promoted to ${state.level})`,
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
                noAcpProjection: buildNoAcpProjection(
                  "seventh",
                  seventhDate,
                  noAcpFirst,
                  (b) => applySeventhIncrement(b, level, seventhData),
                  (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                  { level }
                ),
              });
              } else if (!annualFirst) {
              const nextBasic = applySeventhIncrement(state.basic, level, seventhData);
              state = {
                commission: "seventh",
                basic: nextBasic,
                level,
                total: nextBasic,
              };

              timeline.push({
                date: formatDate(seventhDate),
                event: "Annual increment (next cell in level)",
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
              });
            }

            if (isSameDay(seventhDate, annualIncDate) || seventhDate > annualIncDate) {
              firstDone = true;
            }
          }
        }

        return {
          error: null,
          result: {
            finalState: state,
            timeline,
            transitionDate: SEVENTH_START,
            transitionText:
              "For 1989 cases, pay is calculated in the main table across Fifth, Sixth and Seventh progression automatically.",
            orderContexts: ORDER_RULES.retrospectiveContexts
              .map((ctx) => ({
                id: ctx.id,
                title: ctx.title,
                revisionEffectiveDate: ctx.revisionEffectiveDate,
                orderDate: ctx.orderDate,
                timeline:
                  ctx.timelineSource === "pay1989-pre-fifth-order"
                    ? hiddenTimeline
                    : ctx.timelineSource === "fifth-pre-acp-order"
                      ? fifthAcpRetroTimeline
                    : ctx.timelineSource === "fifth-pre-sixth-order-old"
                      ? fifthOnlyRetroTimeline
                      : ctx.timelineSource === "fifth-pre-sixth-order"
                        ? sixthHiddenTimeline
                          : ctx.id === "sixth-retrospective"
                            ? (() => {
                                const prev = (fifthOnlyRetroTimeline ?? []).filter((r) => {
                                  const rd = parseDisplayDate(r.date);
                                  return !!rd && rd < ctx.revisionEffectiveDate;
                                }).at(-1);
                                if (prev) {
                                  const prevDate = parseDisplayDate(prev.date) as Date;
                                  const clonedDate = new Date(ctx.revisionEffectiveDate.getFullYear(), prevDate.getMonth(), prevDate.getDate());
                                  const cloned: TimelineEntry = { ...prev, date: formatDate(clonedDate) };
                                  return [cloned, ...sixthHiddenTimeline];
                                }
                                return sixthHiddenTimeline;
                              })()
                            : seventhHiddenTimeline,
              }))
              .filter((ctx) => ctx.timeline.length > 0),
          },
        };
      }
    }

    if (commission === "fifth") {
      {
        const fifthRevisedScaleNo = getFifthRevisedScaleNo(selectedPost, currentFifthScaleNo, fifthTables);
        const revisedOrderResult = applyFifthRevisedOrderIfEligible({
          currentDate: cursor,
          cutoffDate: transitionDate,
          state,
          currentFifthScaleNo,
          fifthRevisedScaleNo,
          alreadyApplied: fifthRevisedOrderApplied,
          fifthTables,
        });

        cursor = revisedOrderResult.currentDate;
        state = revisedOrderResult.state;
        currentFifthScaleNo = revisedOrderResult.currentFifthScaleNo;
        fifthRevisedOrderApplied = revisedOrderResult.applied;
        if (revisedOrderResult.timelineEntry) {
          timeline.push(revisedOrderResult.timelineEntry);
        }
      }

      {
        const endExclusive = new Date(Math.min(transitionDate.getTime(), asOf.getTime()) + 24 * 60 * 60 * 1000);
        for (const inc of iterateAnniversaryDates(join, cursor, endExclusive)) {
          cursor = inc;
          const acpYear = findAcpMilestone(cursor, acpMilestones, usedAcpYears);

          if (acpYear) {
            const annualIncremented = getNextBasic(
              getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
              state.basic
            );

            state = {
              commission: "fifth",
              basic: annualIncremented,
            };

            timeline.push({
              date: formatDate(cursor),
              event: "Annual increment",
              commission: "FIFTH",
              basic: state.basic,
            });

            const projectionScaleNo = currentFifthScaleNo;
            const acpResult = applyAcpTransition(state, cursor, {
              currentFifthScaleNo,
              fifthTables,
              fifthScaleNos,
              acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
            });
            state = acpResult.state;
            if (acpResult.currentFifthScaleNo) currentFifthScaleNo = acpResult.currentFifthScaleNo;
            usedAcpYears.add(acpYear);

            timeline.push({
              date: formatDate(cursor),
              event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(cursor)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then promotion-post pay scale to Scale ${currentFifthScaleNo}, revised pay ${extractRangeLabel(fifthTables[currentFifthScaleNo]?.revisedRange)})`,
              commission: "FIFTH",
              basic: state.basic,
              noAcpProjection: buildNoAcpProjection(
                "fifth",
                cursor,
                annualIncremented,
                (b) =>
                  getNextBasic(
                    getBasicsFromTables(fifthTables, (_table, key) => key === projectionScaleNo),
                    b
                  ),
                (d) => nextIncrementDate(join, d)
              ),
            });
          } else {
            state = {
              commission: "fifth",
              basic: getNextBasic(
                getBasicsFromTables(fifthTables, (_table, key) => key === currentFifthScaleNo),
                state.basic
              ),
            };

            timeline.push({
              date: formatDate(cursor),
              event: "Annual increment",
              commission: "FIFTH",
              basic: state.basic,
            });
          }
        }
      }

      if (asOf >= SIXTH_START && isSameDay(transitionDate, SIXTH_START)) {
        const fixed = applyFifthToSixthFixation(
          state.basic,
          currentFifthScaleNo,
          fifthTables,
          sixthTables,
          effectiveSixthTableOverride || undefined
        );
        if (!fixed) {
          return {
            error: "Automatic Fifth to Sixth fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        const revisedSixthGp = getMainTableRevisedCurrentGp(transitionDate, fixed.gradePay, selectedPost?.acpSpecialRule ?? null);

        state = {
          commission: "sixth",
          basic: fixed.basic,
          gradePay: revisedSixthGp,
          total: fixed.basic + revisedSixthGp,
        };

        timeline.push({
          date: formatDate(transitionDate),
          event:
            fixed.selectionMode === "manual-table"
              ? `Automatic fixation to Sixth CPC (Table ${fixed.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixed.tableNo]?.revisedRange)}, chosen from rules options)`
              : fixed.selectionMode === "auto-lowest-gp" && fixed.candidateCount > 1
                ? `Automatic fixation to Sixth CPC (Table ${fixed.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixed.tableNo]?.revisedRange)}, auto-picked from ${fixed.candidateCount} valid tables)`
                : `Automatic fixation to Sixth CPC (Table ${fixed.tableNo}, pay scale ${extractRangeLabel(sixthTables[fixed.tableNo]?.revisedRange)})`,
          commission: "SIXTH",
          basic: fixed.basic,
          gradePay: fixed.gradePay,
          total: fixed.total,
        });

        // Continue with Sixth progression and GP revision, then Seventh fixation.
        let fifthRunningDate = new Date(SIXTH_START.getFullYear(), SIXTH_START.getMonth(), SIXTH_START.getDate());
        const fifthSixthFirstEligible = getJulyIncrementEligibilityDate(SIXTH_START);
        let fifthSixthFirstDone = false;
        let fifthSixthGpRevisionApplied = fifthRunningDate >= MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE;

        while (fifthRunningDate < SEVENTH_START && fifthRunningDate < asOf) {
          const annualIncDate = fifthSixthFirstDone
            ? nextIncrementDate(JULY_1_ANCHOR, fifthRunningDate)
            : fifthSixthFirstEligible > fifthRunningDate
              ? fifthSixthFirstEligible
              : nextIncrementDate(JULY_1_ANCHOR, fifthRunningDate);

          const nextAcp = acpMilestones
            .filter((m) => !usedAcpYears.has(m.years) && m.date > fifthRunningDate)
            .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

          const nextPromotion = promotionDates
            .filter((d) => d > fifthRunningDate)
            .sort((a, b) => a.getTime() - b.getTime())[0];

          let incDate = nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;
          if (nextPromotion && nextPromotion < incDate) incDate = nextPromotion;

          const gpRevisionDate =
            !fifthSixthGpRevisionApplied &&
            fifthRunningDate < MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE &&
            MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE < SEVENTH_START &&
            MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE <= asOf
              ? MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE
              : null;

          if (gpRevisionDate && gpRevisionDate <= incDate) {
            fifthRunningDate = new Date(
              gpRevisionDate.getFullYear(),
              gpRevisionDate.getMonth(),
              gpRevisionDate.getDate()
            );

            const isSameAsInc = gpRevisionDate.getTime() === incDate.getTime();
            const isAnnualIncEvent = isSameAsInc && isSameDay(incDate, annualIncDate) && !(nextAcp && isSameDay(nextAcp.date, incDate));

            if (isAnnualIncEvent) {
              const incrementedBasic = applySixthIncrement(state.basic, state.gradePay ?? 0);
              timeline.push({
                date: formatDate(fifthRunningDate),
                event: "Annual increment (3%)",
                commission: "SIXTH",
                basic: incrementedBasic,
                gradePay: state.gradePay,
                total: incrementedBasic + (state.gradePay ?? 0),
              });
              state = {
                ...state,
                basic: incrementedBasic,
                total: incrementedBasic + (state.gradePay ?? 0),
              };
            }

            const currentGp = state.gradePay ?? 0;
            const gpRevised = getMainTableRevisedCurrentGp(fifthRunningDate, currentGp, selectedPost?.acpSpecialRule ?? null);

            if (gpRevised !== currentGp) {
              state = {
                commission: "sixth",
                basic: state.basic,
                gradePay: gpRevised,
                total: state.basic + gpRevised,
              };
              timeline.push({
                date: formatDate(fifthRunningDate),
                event: `Grade Pay revised as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
                commission: "SIXTH",
                basic: state.basic,
                gradePay: state.gradePay,
                total: state.total,
              });
            }
            fifthSixthGpRevisionApplied = true;

            const acpAtRevision = findAcpMilestone(fifthRunningDate, acpMilestones, usedAcpYears);
            const revisedGpNow = state.gradePay ?? 0;
            const mapping = ACP_AMENDMENT_2013_TRANSITION_MAP[revisedGpNow];

            if (!acpAtRevision && mapping !== undefined) {
              if (isAnnualIncEvent) {
                state = {
                  ...state,
                  gradePay: mapping,
                  total: state.basic + mapping,
                };
              } else {
                const acpResult = applyAcpTransition(state, fifthRunningDate, {
                  currentGradePay: revisedGpNow,
                  sixthGradePaySteps,
                  forceLegacyMapping: false,
                  acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
                });
                state = acpResult.state;
              }

              timeline.push({
                date: formatDate(fifthRunningDate),
                event: `ACP derived from revised GP as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
                commission: "SIXTH",
                basic: state.basic,
                gradePay: state.gradePay,
                total: state.total,
              });

              continue;
            }

            if (gpRevisionDate < incDate) {
              continue;
            }
          }

          if (incDate >= SEVENTH_START || incDate > asOf) break;

          fifthRunningDate = incDate;
          const annualFirst = isSameDay(fifthRunningDate, annualIncDate);
          if (annualFirst) {
            const incrementedBasic = applySixthIncrement(state.basic, state.gradePay ?? 0);
            timeline.push({
              date: formatDate(fifthRunningDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: incrementedBasic,
              gradePay: state.gradePay,
              total: incrementedBasic + (state.gradePay ?? 0),
            });
            state = {
              ...state,
              basic: incrementedBasic,
              total: incrementedBasic + (state.gradePay ?? 0),
            };
          }
          const gp = state.gradePay ?? 0;

          const isPromotion = nextPromotion && isSameDay(fifthRunningDate, nextPromotion);
          if (isPromotion) {
            const promoResult = applySixthPromotion(
              state,
              fifthRunningDate,
              gp,
              sixthGradePaySteps,
              acpMilestones,
              usedAcpYears,
              timeline,
              annualIncDate,
              fifthSixthFirstDone,
              annualFirst
            );
            state = promoResult.state;
            fifthSixthFirstDone = promoResult.firstDone;
            continue;
          }

          const acpYear = findAcpMilestone(fifthRunningDate, acpMilestones, usedAcpYears);

          if (acpYear) {
            const noAcpFirst = applySixthIncrement(state.basic, gp);
            const acpResult = applyAcpTransition(state, fifthRunningDate, {
              currentGradePay: gp,
              sixthGradePaySteps,
              forceLegacyMapping: false,
              acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
            });
            state = acpResult.state;
            usedAcpYears.add(acpYear);

            timeline.push({
              date: formatDate(fifthRunningDate),
              event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(fifthRunningDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then next grade pay to ${state.gradePay ?? gp})`,
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
              noAcpProjection: buildNoAcpProjection(
                "sixth",
                fifthRunningDate,
                noAcpFirst,
                (b) => applySixthIncrement(b, gp),
                (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                { gradePay: gp }
              ),
            });
          } else if (!annualFirst) {
            const nextBasic = applySixthIncrement(state.basic, gp);
            state = {
              ...state,
              basic: nextBasic,
              gradePay: gp,
              total: nextBasic + gp,
            };

            timeline.push({
              date: formatDate(fifthRunningDate),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
            });
          }

          if (isSameDay(fifthRunningDate, annualIncDate) || fifthRunningDate > annualIncDate) {
            fifthSixthFirstDone = true;
          }
        }

        if (asOf < SEVENTH_START) {
          return {
            error: null,
            result: {
              finalState: state,
              timeline,
              transitionDate: asOf,
              transitionText:
                "For Fifth-origin cases, pay is calculated across Sixth and Seventh progression automatically.",
              orderContexts: buildOrderContextsFromMainTimeline(timeline),
            },
          };
        }

        const fixedToSeventh = applySixthToSeventhFixation(
          state.basic,
          state.gradePay ?? 0,
          seventhData,
          selectedPost?.seventh?.level
        );
        if (!fixedToSeventh) {
          return {
            error: "Automatic Sixth to Seventh fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "seventh",
          basic: fixedToSeventh.basic,
          level: fixedToSeventh.level,
          total: fixedToSeventh.total,
        };

        timeline.push({
          date: formatDate(SEVENTH_START),
          event: `Automatic fixation to Seventh CPC (${fixedToSeventh.level}, revised pay ${extractRangeLabel((seventhData?.payMatrix?.[fixedToSeventh.level]?.steps ?? []).join("-"))})`,
          commission: "SEVENTH",
          basic: state.basic,
          total: state.total,
          level: state.level,
        });

        {
          let seventhDate = new Date(SEVENTH_START.getFullYear(), SEVENTH_START.getMonth(), SEVENTH_START.getDate());
          const seventhFirstEligible = getJulyIncrementEligibilityDate(SEVENTH_START);
          let seventhFirstDone = false;

          while (seventhDate < asOf) {
            const annualIncDate = seventhFirstDone
              ? nextIncrementDate(JULY_1_ANCHOR, seventhDate)
              : seventhFirstEligible > seventhDate
                ? seventhFirstEligible
                : nextIncrementDate(JULY_1_ANCHOR, seventhDate);

            const nextAcp = acpMilestones
              .filter((m) => !usedAcpYears.has(m.years) && m.date > seventhDate)
              .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

            const eventDate = nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;

            if (eventDate > asOf) break;

            if (!macpApplied && eventDate >= macpEffectiveDate) {
              applyMacpIfNeeded(macpEffectiveDate);
              macpApplied = true;
            }

            seventhDate = eventDate;
            const level = state.level;
            if (!level) break;

            const acpYear = findAcpMilestone(seventhDate, acpMilestones, usedAcpYears);
            if (acpYear) {
              const noAcpFirst = applySeventhIncrement(state.basic, level, seventhData);
              state = applySeventhAcpTransition(state, level, seventhData);
              usedAcpYears.add(acpYear);

              timeline.push({
                date: formatDate(seventhDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(seventhDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (promoted to ${state.level})`,
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
                noAcpProjection: buildNoAcpProjection(
                  "seventh",
                  seventhDate,
                  noAcpFirst,
                  (b) => applySeventhIncrement(b, level, seventhData),
                  (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                  { level }
                ),
              });
            } else {
              const nextBasic = applySeventhIncrement(state.basic, level, seventhData);
              state = {
                commission: "seventh",
                basic: nextBasic,
                level,
                total: nextBasic,
              };

              timeline.push({
                date: formatDate(seventhDate),
                event: "Annual increment (next cell in level)",
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
              });
            }

            if (isSameDay(seventhDate, annualIncDate) || seventhDate > annualIncDate) {
              seventhFirstDone = true;
            }
          }
        }

        return {
          error: null,
          result: {
            finalState: state,
            timeline,
            transitionDate: SEVENTH_START,
            transitionText:
              "For Fifth-origin cases, pay is calculated across Sixth and Seventh progression automatically.",
            orderContexts: buildOrderContextsFromMainTimeline(timeline),
          },
        };
      }
    }

    if (commission === "sixth") {
      const firstEligible = getJulyIncrementEligibilityDate(join);
      let firstDone = false;
      let sixthGpRevisionApplied = cursor >= MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE;

      while (cursor < transitionDate && cursor < asOf) {
        const annualIncDate = firstDone
          ? nextIncrementDate(JULY_1_ANCHOR, cursor)
          : firstEligible > cursor
            ? firstEligible
            : nextIncrementDate(JULY_1_ANCHOR, cursor);

        const nextAcp = acpMilestones
          .filter((m) => !usedAcpYears.has(m.years) && m.date > cursor)
          .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

        const nextPromotion = promotionDates
          .filter((d) => d > cursor)
          .sort((a, b) => a.getTime() - b.getTime())[0];

        // Prefer ACP when it coincides with the annual increment date.
        let incDate = nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;
        if (nextPromotion && nextPromotion < incDate) incDate = nextPromotion;

        const gpRevisionDate =
          !sixthGpRevisionApplied &&
          cursor < MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE &&
          MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE < transitionDate &&
          MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE <= asOf
            ? MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE
            : null;

        if (gpRevisionDate && gpRevisionDate <= incDate) {
          cursor = new Date(
            gpRevisionDate.getFullYear(),
            gpRevisionDate.getMonth(),
            gpRevisionDate.getDate()
          );

          // If the GP revision date equals the chosen event date and that
          // event is the annual increment (not an ACP or promotion), give
          // the annual increment first.
          const isSameAsInc = gpRevisionDate.getTime() === incDate.getTime();
          const isAnnualIncEvent = isSameAsInc && isSameDay(incDate, annualIncDate) && !(nextAcp && isSameDay(nextAcp.date, incDate));

          if (isAnnualIncEvent) {
            const incrementedBasic = applySixthIncrement(state.basic, state.gradePay ?? 0);
            timeline.push({
              date: formatDate(cursor),
              event: "Annual increment (3%)",
              commission: "SIXTH",
              basic: incrementedBasic,
              gradePay: state.gradePay,
              total: incrementedBasic + (state.gradePay ?? 0),
            });
            state = {
              ...state,
              basic: incrementedBasic,
              total: incrementedBasic + (state.gradePay ?? 0),
            };
          }

          const currentGp = state.gradePay ?? 0;
          const revisedGp = getMainTableRevisedCurrentGp(cursor, currentGp, selectedPost?.acpSpecialRule ?? null);

          if (revisedGp !== currentGp) {
            state = {
              commission: "sixth",
              basic: state.basic,
              gradePay: revisedGp,
              total: state.basic + revisedGp,
            };

            timeline.push({
              date: formatDate(cursor),
              event: `Grade Pay revised as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
            });
          }

          sixthGpRevisionApplied = true;

          const acpAtRevision = findAcpMilestone(cursor, acpMilestones, usedAcpYears);
          const revisedGpNow = state.gradePay ?? 0;
          const mapping = ACP_AMENDMENT_2013_TRANSITION_MAP[revisedGpNow];

          if (!acpAtRevision && mapping !== undefined) {
            if (isAnnualIncEvent) {
              state = {
                ...state,
                gradePay: mapping,
                total: state.basic + mapping,
              };
            } else {
              const acpResult = applyAcpTransition(state, cursor, {
                currentGradePay: revisedGpNow,
                sixthGradePaySteps,
                forceLegacyMapping: false,
                acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
              });
              state = acpResult.state;
            }

            timeline.push({
              date: formatDate(cursor),
              event: `ACP derived from revised GP as per ACP amendment order (effective ${formatDate(MAIN_TABLE_ACP_REVISED_EFFECTIVE_DATE)})`,
              commission: "SIXTH",
              basic: state.basic,
              gradePay: state.gradePay,
              total: state.total,
            });

            continue;
          }

          if (gpRevisionDate < incDate) {
            continue;
          }
        }

        if (incDate >= transitionDate || incDate > asOf) break;

        cursor = incDate;
        const gp = state.gradePay ?? 0;

        const isPromotion = nextPromotion && isSameDay(cursor, nextPromotion);
        if (isPromotion) {
          const promoResult = applySixthPromotion(
            state,
            cursor,
            gp,
            sixthGradePaySteps,
            acpMilestones,
            usedAcpYears,
            timeline,
            annualIncDate,
            firstDone
          );
          state = promoResult.state;
          firstDone = promoResult.firstDone;
          continue;
        }

        const acpYear = findAcpMilestone(cursor, acpMilestones, usedAcpYears);

        if (acpYear) {
          const noAcpFirst = applySixthIncrement(state.basic, gp);
          const acpResult = applyAcpTransition(state, cursor, {
            currentGradePay: gp,
            sixthGradePaySteps,
            forceLegacyMapping: false,
            acpSpecialRule: selectedPost?.acpSpecialRule ?? null,
          });
          state = acpResult.state;
          usedAcpYears.add(acpYear);

          timeline.push({
            date: formatDate(cursor),
            event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(cursor)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (Rule 26A increment, then next grade pay to ${state.gradePay ?? gp})`,
            commission: "SIXTH",
            basic: state.basic,
            gradePay: state.gradePay,
            total: state.total,
            noAcpProjection: buildNoAcpProjection(
              "sixth",
              cursor,
              noAcpFirst,
              (b) => applySixthIncrement(b, gp),
              (d) => nextIncrementDate(JULY_1_ANCHOR, d),
              { gradePay: gp }
            ),
          });
        } else {
          const nextBasic = applySixthIncrement(state.basic, gp);
          state = {
            ...state,
            basic: nextBasic,
            gradePay: gp,
            total: nextBasic + gp,
          };

          timeline.push({
            date: formatDate(cursor),
            event: "Annual increment (3%)",
            commission: "SIXTH",
            basic: state.basic,
            gradePay: state.gradePay,
            total: state.total,
          });
        }

        if (isSameDay(cursor, annualIncDate) || cursor > annualIncDate) {
          firstDone = true;
        }
      }

      if (asOf >= SEVENTH_START && isSameDay(transitionDate, SEVENTH_START)) {
        const fixed = applySixthToSeventhFixation(
          state.basic,
          state.gradePay ?? 0,
          seventhData,
          selectedPost?.seventh?.level
        );
        if (!fixed) {
          return {
            error: "Automatic Sixth to Seventh fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "seventh",
          basic: fixed.basic,
          level: fixed.level,
          total: fixed.total,
        };

        timeline.push({
          date: formatDate(transitionDate),
          event: `Automatic fixation to Seventh CPC (${fixed.level}, revised pay ${extractRangeLabel((seventhData?.payMatrix?.[fixed.level]?.steps ?? []).join("-"))})`,
          commission: "SEVENTH",
          basic: state.basic,
          total: state.total,
          level: state.level,
        });

        {
          let seventhDate = new Date(transitionDate.getFullYear(), transitionDate.getMonth(), transitionDate.getDate());
          const firstEligible = getJulyIncrementEligibilityDate(transitionDate);
          let firstDone = false;

          while (seventhDate < asOf) {
            const annualIncDate = firstDone
              ? nextIncrementDate(JULY_1_ANCHOR, seventhDate)
              : firstEligible > seventhDate
                ? firstEligible
                : nextIncrementDate(JULY_1_ANCHOR, seventhDate);

            const nextAcp = acpMilestones
              .filter((m) => !usedAcpYears.has(m.years) && m.date > seventhDate)
              .sort((a, b) => a.date.getTime() - b.date.getTime())[0];

            const eventDate =
              nextAcp && nextAcp.date <= annualIncDate ? nextAcp.date : annualIncDate;

            if (eventDate > asOf) break;

            seventhDate = eventDate;
            const level = state.level;
            if (!level) break;

            if (!macpApplied && seventhDate >= macpEffectiveDate) {
              applyMacpIfNeeded(macpEffectiveDate);
              macpApplied = true;
            }

            const acpYear = findAcpMilestone(seventhDate, acpMilestones, usedAcpYears);
            if (acpYear) {
              const noAcpFirst = applySeventhIncrement(state.basic, level, seventhData);
              state = applySeventhAcpTransition(state, level, seventhData);
              usedAcpYears.add(acpYear);

              timeline.push({
                date: formatDate(seventhDate),
                event: `${getAcpOrdinal(acpYear)} ${getProgressionTerm(seventhDate)} after ${acpYear} years ${getAcpPolicyNote(acpYear)} (promoted to ${state.level})`,
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
                noAcpProjection: buildNoAcpProjection(
                  "seventh",
                  seventhDate,
                  noAcpFirst,
                  (b) => applySeventhIncrement(b, level, seventhData),
                  (d) => nextIncrementDate(JULY_1_ANCHOR, d),
                  { level }
                ),
              });
            } else {
              const nextBasic = applySeventhIncrement(state.basic, level, seventhData);
              state = {
                commission: "seventh",
                basic: nextBasic,
                level,
                total: nextBasic,
              };

              timeline.push({
                date: formatDate(seventhDate),
                event: "Annual increment (next cell in level)",
                commission: "SEVENTH",
                basic: state.basic,
                total: state.total,
                level: state.level,
              });
            }

            if (isSameDay(seventhDate, annualIncDate) || seventhDate > annualIncDate) {
              firstDone = true;
            }
          }
        }

        return {
          error: null,
          result: {
            finalState: state,
            timeline,
            transitionDate,
            transitionText: "Calculated from joining date up to Seventh CPC transition with automatic fixation.",
            orderContexts: buildOrderContextsFromMainTimeline(timeline),
          },
        };
      }
    }

    

    return {
      error: null,
      result: {
        finalState: state,
        timeline,
        transitionDate,
        orderContexts: buildOrderContextsFromMainTimeline(timeline),
      },
    };
  }, [
    effectivePay1989Basic,
    pay1989Basics,
    pay1989Tables,
    selectedPay1989Revised,
    effectiveFifthBasic,
    fifthBasics,
    fifthScaleNo,
    fifthTables,
    joiningDate,
    retirementDate,
    loadError,
    loading,
    seventhData,
    sixthBasic,
    sixthGradePay,
    effectiveSixthTableOverride,
    sixthTables,
    effectiveSeventhBasic,
    pay1989RevisedOptions,
    postPayFixations,
    selectedPost,
    selectedQualificationOption,
    fifthTransitionQualificationFloor,
    promotions,
    effectiveSeventhLevel,
  ]);

  return (
    <article className="w-full max-w-7xl mx-auto px-2 pt-2 sm:px-3 lg:px-4">
      <div className="space-y-2">
        <div>
          <h1>Automatic Pay Fixation to Next Commission</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Enter joining date. The tool auto-detects initial commission, applies increments till next commission, and performs fixation automatically.
          </p>
        </div>

        <div className="not-prose rounded-2xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-2.5 shadow-sm text-sm sm:text-base text-blue-900 dark:text-blue-100">
          Initial commission is automatic:
          <ul className="list-disc pl-5 mt-2">
            <li>Before 01-09-1996: 1989 Pay Rules</li>
            <li>Before 01-01-2006: Fifth CPC</li>
            <li>01-01-2006 to 31-12-2015: Sixth CPC</li>
            <li>From 01-01-2016: Seventh CPC</li>
          </ul>
        </div>

        <section className="not-prose rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 sm:p-4 shadow-sm space-y-2">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-1">Input</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 w-full items-start">
            <div>
              <label
                htmlFor="joining-date"
                className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Joining Date
              </label>
              <div className="relative group mt-1">
                <input
                  id="joining-date"
                  ref={joiningInputRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={joiningDateInput}
                  onChange={(e) => handleJoiningDateInputChange(e.target.value)}
                  onBlur={handleJoiningDateBlur}
                  onFocus={() => setJoiningDateError("")}
                  className="date-entry-input w-full h-12 px-0 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4"
                />
                <input
                  ref={joiningDatePickerRef}
                  type="date"
                  value={joiningDate}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setJoiningDate(iso);
                    setJoiningDateInput(isoToDisplayDate(iso));
                    applyPostMapping(selectedPostId, iso);
                    setJoiningDateError(validateDisplayDate(isoToDisplayDate(iso)));
                  }}
                  className="absolute opacity-0 w-0 h-0 pointer-events-none"
                  tabIndex={-1}
                  aria-hidden="true"
                  style={{ colorScheme: "light dark" }}
                />
                <button
                  type="button"
                  onClick={() => joiningDatePickerRef.current?.showPicker?.()}
                  className="absolute right-0 bottom-4 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  aria-label="Open calendar"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </button>
                <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
              </div>

              {joiningDateError ? (
                <p className="text-xs text-red-600 dark:text-red-400 mt-2 font-medium">{joiningDateError}</p>
              ) : (
                <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">Enter date in DD/MM/YYYY format</p>
              )}
            </div>

            <div>
              <label
                htmlFor="retirement-date"
                className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Retirement Date
              </label>
              <div className="relative group mt-1">
                <input
                  id="retirement-date"
                  ref={retirementInputRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={retirementDateInput}
                  onChange={(e) => handleRetirementDateInputChange(e.target.value)}
                  onBlur={handleRetirementDateBlur}
                  onFocus={() => setRetirementDateError("")}
                  className="date-entry-input w-full h-12 px-0 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4"
                />
                <input
                  ref={retirementDatePickerRef}
                  type="date"
                  value={retirementDate}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setRetirementDate(iso);
                    setRetirementDateInput(isoToDisplayDate(iso));
                    const retirementParsed = parseInputDate(iso);
                    const joinParsed = parseInputDate(joiningDate);
                    if (!retirementParsed) {
                      setRetirementDateError("Enter a valid retirement date");
                      return;
                    }
                    if (joinParsed && retirementParsed < joinParsed) {
                      setRetirementDateError("Retirement date must be on or after joining date");
                      return;
                    }
                    setRetirementDateError("");
                  }}
                  className="absolute opacity-0 w-0 h-0 pointer-events-none"
                  tabIndex={-1}
                  aria-hidden="true"
                  style={{ colorScheme: "light dark" }}
                />
                <button
                  type="button"
                  onClick={() => retirementDatePickerRef.current?.showPicker?.()}
                  className="absolute right-0 bottom-4 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  aria-label="Open retirement date calendar"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </button>
                <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
              </div>
              {retirementDateError ? (
                <p className="text-xs text-red-600 dark:text-red-400 mt-2 font-medium">{retirementDateError}</p>
              ) : (
                <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">Enter date in DD/MM/YYYY format</p>
              )}
            </div>

            <div>
              <label
                htmlFor="post-select"
                className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Post
              </label>
              <select
                id="post-select"
                value={selectedPostId}
                onChange={(e) => handlePostSelectionChange(e.target.value)}
                className="mt-1 w-full rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-3 text-gray-900 dark:text-gray-100"
              >
                {postPayFixations
                  .filter((post) => !post.promotionOnly && post.id !== PRINCIPAL_POST_ID)
                  .map((post) => (
                  <option key={post.id} value={post.id}>
                    {post.name}
                  </option>
                ))}
                <option value={OTHER_POST_ID}>Other</option>
              </select>
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                Shared post mapping source: post-pay-fixations.json
              </p>
            </div>

            {qualificationOptions.length > 0 && (
              <div>
                <label
                  htmlFor="qualification-mode"
                  className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
                >
                  Qualification Benefit
                </label>
                <select
                  id="qualification-mode"
                  value={effectiveQualificationMode}
                  onChange={(e) => setQualificationMode(e.target.value as QualificationMode)}
                  className="mt-1 w-full rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-3 text-gray-900 dark:text-gray-100"
                >
                  <option value="none">No qualification benefit</option>
                  {qualificationOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                  Applied when qualification options are available for the auto-selected commission
                </p>
              </div>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="promotion-display" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                Promotions
              </label>
              <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col">
                  <div className="flex gap-2 items-center">
                    <div className="relative group flex-1">
                      <input
                        id="promotion-display"
                        ref={promotionInputRef}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="DD/MM/YYYY"
                        maxLength={10}
                        value={promotionInputDisplay}
                        onChange={(e) => handlePromotionInputChange(e.target.value)}
                        onBlur={handlePromotionBlur}
                        onFocus={() => {}}
                        className="date-entry-input w-full h-14 px-0 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4"
                      />
                      <input
                        ref={promotionDatePickerRef}
                        type="date"
                        value={promotionDate}
                        onChange={(e) => {
                          const iso = e.target.value;
                          setPromotionDate(iso);
                          setPromotionInputDisplay(isoToDisplayDate(iso));
                        }}
                        className="absolute opacity-0 w-0 h-0 pointer-events-none"
                        tabIndex={-1}
                        aria-hidden="true"
                        style={{ colorScheme: "light dark" }}
                      />
                      <button
                        type="button"
                        onClick={() => promotionDatePickerRef.current?.showPicker?.()}
                        className="absolute right-0 bottom-4 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        aria-label="Open calendar"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </button>
                      <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
                    </div>

                    <button
                      type="button"
                      onClick={addPromotion}
                      className="h-14 flex items-center rounded-lg bg-blue-600 text-white px-4"
                    >
                      Add
                    </button>
                  </div>

                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">On a promotion date the tool grants the next grade pay and skips the next ACP.</p>
                </div>

                <div className="mt-2 sm:mt-0 bg-blue-50 dark:bg-blue-900 border border-blue-200 dark:border-blue-700 rounded-lg p-3 text-sm text-blue-900 dark:text-blue-100 h-full">
                  <div className="font-semibold mb-2">Added promotions</div>
                  {promotions.length === 0 ? (
                    <div className="text-gray-500">No promotions added</div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {promotions.map((p, idx) => (
                        <div key={p} className="flex items-center justify-between bg-white dark:bg-gray-800 rounded px-2 py-1 shadow-sm">
                          <div className="text-sm font-medium">{isoToDisplayDate(p)}</div>
                          <button
                            type="button"
                            onClick={() => removePromotion(idx)}
                            className="text-sm text-red-600"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {startCommission && (
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 p-3 text-sm text-gray-700 dark:text-gray-300">
              {selectedPost ? (
                <>
                  Selected post: <strong>{selectedPost.name}</strong>
                  <span> | </span>
                </>
              ) : null}
              Auto-selected initial commission: <strong>{startCommission.toUpperCase()}</strong>
              {nextCommissionDate ? ` | Next transition date: ${formatDate(nextCommissionDate)}` : " | No next commission configured"}
            </div>
          )}

          {startCommission === "fifth" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800">
              <div>
                <label htmlFor="fifth-scale" className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  Fifth CPC Scale No.
                </label>
                <select
                  id="fifth-scale"
                  value={fifthScaleNo}
                  onChange={(e) => {
                    const nextScaleNo = e.target.value;
                    setFifthScaleNo(nextScaleNo);
                    if (!getFifthToSixthCandidates(nextScaleNo, fifthTables, sixthTables).some((item) => item.tableNo === sixthTableOverride)) {
                      setSixthTableOverride("");
                    }
                  }}
                  className="mt-1 w-full rounded-lg border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {fifthScaleOptions.map((scaleNo) => (
                    <option key={scaleNo} value={scaleNo}>
                      Scale {scaleNo} ({fifthTables[scaleNo]?.revisedRange})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="fifth-basic" className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  Starting Fifth Basic Pay
                </label>
                <select
                  id="fifth-basic"
                  value={effectiveFifthBasic}
                  onChange={(e) => setFifthBasic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {fifthBasics.map((basic) => (
                    <option key={basic} value={basic}>
                      {formatCurrency(basic)}
                    </option>
                  ))}
                </select>
              </div>

              {fifthToSixthCandidates.length > 1 && (
                <div className="sm:col-span-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 p-3">
                  <p className="text-sm text-amber-900 dark:text-amber-200 font-semibold">
                    Multiple valid Sixth fixation tables found for this scale.
                  </p>
                  <p className="text-xs text-amber-900 dark:text-amber-200 mt-1">
                    In Education section entries, the same pre-revised scale can map to different Grade Pays based on post/cadre and senior/selection scale status. Select the table that matches your post on 01-01-2006.
                  </p>
                  <label htmlFor="sixth-table-override" className="mt-2 block text-sm font-semibold text-amber-900 dark:text-amber-200">
                    Sixth Fixation Table (Optional Override)
                  </label>
                  <select
                    id="sixth-table-override"
                    value={effectiveSixthTableOverride}
                    onChange={(e) => setSixthTableOverride(e.target.value)}
                    className="mt-1 w-full sm:w-[28rem] rounded-lg border-2 border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                  >
                    <option value="">Auto (lowest GP among valid tables)</option>
                    {fifthToSixthCandidates.map((item) => (
                      <option key={item.tableNo} value={item.tableNo}>
                        Table {item.tableNo} | Existing Scale {item.existingScale ?? "-"} | Range {item.range} | GP {item.gradePay}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {startCommission === "pay1989" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-sky-50 dark:bg-sky-950 border border-sky-200 dark:border-sky-800">
              <div>
                <label htmlFor="p89-scale" className="text-sm font-semibold text-sky-900 dark:text-sky-200">
                  1989 Scale No.
                </label>
                <select
                  id="p89-scale"
                  value={effectivePay1989RevisedKey}
                  onChange={(e) => setPay1989RevisedKey(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-sky-300 dark:border-sky-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {pay1989RevisedOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      Revised Scale {opt.revisedScale} ({opt.revisedRange})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="p89-basic" className="text-sm font-semibold text-sky-900 dark:text-sky-200">
                  Starting 1989 Revised Basic
                </label>
                <select
                  id="p89-basic"
                  value={effectivePay1989Basic}
                  onChange={(e) => setPay1989Basic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-sky-300 dark:border-sky-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {pay1989Basics.map((basic) => (
                    <option key={basic} value={basic}>
                      {formatCurrency(basic)}
                    </option>
                  ))}
                </select>
              </div>

            </div>
          )}

          {startCommission === "sixth" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800">
              <div>
                <label htmlFor="sixth-basic" className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Starting Sixth Basic (Pay Band)
                </label>
                <input
                  id="sixth-basic"
                  type="number"
                  min={0}
                  value={sixthBasic}
                  onChange={(e) => setSixthBasic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-emerald-300 dark:border-emerald-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label htmlFor="sixth-gp" className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Starting Grade Pay
                </label>
                <input
                  id="sixth-gp"
                  type="number"
                  min={0}
                  value={sixthGradePay}
                  onChange={(e) => setSixthGradePay(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-emerald-300 dark:border-emerald-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                />
              </div>
            </div>
          )}

          {startCommission === "seventh" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-violet-50 dark:bg-violet-950 border border-violet-200 dark:border-violet-800">
              <div>
                <label htmlFor="seventh-level" className="text-sm font-semibold text-violet-900 dark:text-violet-200">
                  Starting Seventh CPC Level
                </label>
                <select
                  id="seventh-level"
                  value={effectiveSeventhLevel}
                  onChange={(e) => {
                    const level = e.target.value;
                    setSeventhLevel(level);
                    setSeventhBasic(String(seventhData?.payMatrix[level]?.steps[0] ?? ""));
                  }}
                  className="mt-1 w-full rounded-lg border-2 border-violet-300 dark:border-violet-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {seventhLevels.map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="seventh-basic" className="text-sm font-semibold text-violet-900 dark:text-violet-200">
                  Starting Seventh Basic
                </label>
                <select
                  id="seventh-basic"
                  value={effectiveSeventhBasic}
                  onChange={(e) => setSeventhBasic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-violet-300 dark:border-violet-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {seventhBasics.map((basic) => (
                    <option key={basic} value={basic}>{formatCurrency(basic)}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        <section className="not-prose rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 sm:p-4 shadow-sm space-y-2">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-1">Result</h2>

          {loading && <p className="text-gray-600 dark:text-gray-300">Loading fixation tables...</p>}

          {calculation.error && !loading && (
            <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950 p-3 text-red-800 dark:text-red-200 text-sm">
              {calculation.error}
            </div>
          )}

          {calculation.result && !calculation.error && (
            <div className="space-y-3">
              {calculation.result.transitionText && (
                <div className="rounded-lg border border-blue-300 bg-blue-50 dark:bg-blue-950 p-3 text-blue-800 dark:text-blue-200 text-sm">
                  {calculation.result.transitionText}
                </div>
              )}

              <div className="rounded-2xl border border-green-300 bg-green-50 dark:bg-green-950 p-3 shadow-sm">
                <p className="text-sm text-green-800 dark:text-green-200">
                  Final state
                  {calculation.result.transitionDate ? ` on ${formatDate(calculation.result.transitionDate)}` : ""}
                </p>
                <p className="text-2xl font-bold text-green-900 dark:text-green-100">
                  {calculation.result.finalState.total
                    ? formatCurrency(calculation.result.finalState.total)
                    : calculation.result.finalState.basic > 0
                      ? formatCurrency(calculation.result.finalState.basic)
                      : "Not applicable"}
                </p>
                <p className="text-sm text-green-800 dark:text-green-200">
                  Commission: {calculation.result.finalState.commission.toUpperCase()}
                  {calculation.result.finalState.level ? ` | Level: ${calculation.result.finalState.level}` : ""}
                  {calculation.result.finalState.gradePay ? ` | GP: ${formatCurrency(calculation.result.finalState.gradePay)}` : ""}
                </p>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm">
                <table className="w-full min-w-[700px] border-collapse text-sm">
                  <thead className="bg-gray-100 dark:bg-gray-800">
                    <tr>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left whitespace-nowrap w-28">Date</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Event</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Commission</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Basic</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Grade Pay</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Level</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculation.result.timeline.map((row, idx) => {
                      const rowDate = parseDisplayDate(row.date);
                      const progressionTerm = rowDate ? getProgressionTerm(rowDate) : "ACP";
                      const prevRow = idx > 0 ? calculation.result!.timeline[idx - 1] : null;
                      const prevRowDate = prevRow ? parseDisplayDate(prevRow.date) : null;
                      const isFixationRow = /automatic fixation/i.test(row.event);
                      const inlineOrderContexts = (calculation.result!.orderContexts ?? []).filter(
                        (ctx) => {
                          if (!rowDate) return false;

                          // Show transition retro boxes directly above their fixation rows.
                          if (ctx.id === "fifth-retrospective") {
                            return isFixationRow && isSameDay(rowDate, ctx.revisionEffectiveDate);
                          }

                          if (ctx.id === "fifth-acp-retrospective") {
                            return rowDate >= ctx.revisionEffectiveDate && (!prevRowDate || prevRowDate < ctx.revisionEffectiveDate);
                          }

                          if (ctx.id === "fifth-to-sixth-old-retrospective") {
                            return isFixationRow && /sixth cpc/i.test(row.event);
                          }

                          if (ctx.id === "sixth-retrospective") {
                            return isFixationRow && /sixth cpc/i.test(row.event);
                          }

                          if (ctx.id === "seventh-retrospective") {
                            return isFixationRow && isSameDay(rowDate, ctx.revisionEffectiveDate);
                          }

                          // Keep order-date threshold behavior for amendment-style contexts.
                          return rowDate >= ctx.orderDate && (!prevRowDate || prevRowDate < ctx.orderDate);
                        }
                      );
                      const preRowOrderContexts = inlineOrderContexts;
                      const postRowOrderContexts: RetrospectiveContext[] = [];
                      const noAcpProjection = row.noAcpProjection ?? [];

                      return (
                        <Fragment key={`${row.date}-${row.event}-${idx}`}>
                          {noAcpProjection.length > 0 && (
                            <tr key={`no-acp-${row.date}-${idx}`}>
                              <td colSpan={7} className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 bg-amber-50/70 dark:bg-amber-950/30">
                                <details>
                                  <summary className="cursor-pointer text-sm font-semibold text-amber-900 dark:text-amber-200">
                                    No {progressionTerm} projection (next 2 annual increments)
                                  </summary>
                                  <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                                    Counterfactual view: shows next two increments as if {progressionTerm} had not been applied.
                                  </p>
                                  <div className="mt-2 overflow-x-auto rounded border border-amber-200 dark:border-amber-800 bg-white/80 dark:bg-black/20">
                                    <table className="w-full min-w-[620px] border-collapse text-xs">
                                      <thead className="bg-amber-100 dark:bg-amber-900/50">
                                        <tr>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-left whitespace-nowrap w-24">Date</th>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-left">Event</th>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-left">Commission</th>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-right">Basic Pay</th>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-right">Grade Pay</th>
                                          <th className="border-b border-amber-200 dark:border-amber-800 px-2 py-1 text-right">Total Pay</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {noAcpProjection.map((projRow, projIdx) => (
                                          <tr key={`no-acp-${row.date}-${idx}-${projIdx}`}>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1 whitespace-nowrap">{projRow.date}</td>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1">{projRow.event}</td>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1">{projRow.commission}</td>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1 text-right">{formatCurrency(projRow.basic)}</td>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1 text-right">
                                              {typeof projRow.gradePay === "number" ? formatCurrency(projRow.gradePay) : "-"}
                                            </td>
                                            <td className="border-b border-amber-100 dark:border-amber-900 px-2 py-1 text-right">
                                              {formatCurrency(
                                                projRow.total ??
                                                  (typeof projRow.gradePay === "number"
                                                    ? projRow.basic + projRow.gradePay
                                                    : projRow.basic)
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </details>
                              </td>
                            </tr>
                          )}

                          {preRowOrderContexts.map((ctx) => (
                            <tr key={`${ctx.id}-${row.date}-${idx}`}>
                              <td colSpan={7} className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 bg-indigo-50/60 dark:bg-indigo-950/30">
                                <details>
                                  <summary className="cursor-pointer text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                                    {ctx.title}
                                  </summary>
                                  <p className="mt-2 text-xs text-indigo-900 dark:text-indigo-200">
                                    This revised fixation is shown before order-date implementation in the main table.
                                  </p>
                                  <p className="mt-1 text-xs text-indigo-900 dark:text-indigo-200">
                                    Order date: {formatDate(ctx.orderDate)} | Effective from: {formatDate(ctx.revisionEffectiveDate)}
                                  </p>
                                  <div className="mt-2 overflow-x-auto rounded border border-indigo-200 dark:border-indigo-800 bg-white/80 dark:bg-black/20">
                                    <table className="w-full min-w-[620px] border-collapse text-xs">
                                      <thead className="bg-indigo-100 dark:bg-indigo-900/50">
                                        <tr>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left whitespace-nowrap w-24">Date</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left">Event</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left">Commission</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Basic Pay</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Grade Pay</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Total Pay</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {ctx.timeline.map((hiddenRow, hiddenIdx) => (
                                          <tr key={`${ctx.id}-${hiddenRow.date}-${hiddenRow.event}-inline-${hiddenIdx}`}>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 whitespace-nowrap">{hiddenRow.date}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1">{hiddenRow.event}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1">{hiddenRow.commission}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">{formatCurrency(hiddenRow.basic)}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">
                                              {typeof hiddenRow.gradePay === "number" ? formatCurrency(hiddenRow.gradePay) : "-"}
                                            </td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">
                                              {formatCurrency(
                                                hiddenRow.total ??
                                                  (typeof hiddenRow.gradePay === "number"
                                                    ? hiddenRow.basic + hiddenRow.gradePay
                                                    : hiddenRow.basic)
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </details>
                              </td>
                            </tr>
                          ))}

                          <tr className="odd:bg-white even:bg-gray-50 dark:odd:bg-gray-900 dark:even:bg-gray-800/40">
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 whitespace-nowrap">{row.date}</td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.event}</td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.commission}</td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">{formatCurrency(row.basic)}</td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">
                              {row.gradePay ? formatCurrency(row.gradePay) : "-"}
                            </td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.level ?? "-"}</td>
                            <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">
                              {formatCurrency(
                                row.total ??
                                  (typeof row.gradePay === "number"
                                    ? row.basic + row.gradePay
                                    : row.basic)
                              )}
                            </td>
                          </tr>

                          {postRowOrderContexts.map((ctx) => (
                            <tr key={`${ctx.id}-${row.date}-${idx}-post`}>
                              <td colSpan={7} className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 bg-indigo-50/60 dark:bg-indigo-950/30">
                                <details>
                                  <summary className="cursor-pointer text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                                    {ctx.title}
                                  </summary>
                                  <p className="mt-2 text-xs text-indigo-900 dark:text-indigo-200">
                                    This revised fixation is shown before order-date implementation in the main table.
                                  </p>
                                  <p className="mt-1 text-xs text-indigo-900 dark:text-indigo-200">
                                    Order date: {formatDate(ctx.orderDate)} | Effective from: {formatDate(ctx.revisionEffectiveDate)}
                                  </p>
                                  <div className="mt-2 overflow-x-auto rounded border border-indigo-200 dark:border-indigo-800 bg-white/80 dark:bg-black/20">
                                    <table className="w-full min-w-[620px] border-collapse text-xs">
                                      <thead className="bg-indigo-100 dark:bg-indigo-900/50">
                                        <tr>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left whitespace-nowrap w-24">Date</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left">Event</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-left">Commission</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Basic Pay</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Grade Pay</th>
                                          <th className="border-b border-indigo-200 dark:border-indigo-800 px-2 py-1 text-right">Total Pay</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {ctx.timeline.map((hiddenRow, hiddenIdx) => (
                                          <tr key={`${ctx.id}-${hiddenRow.date}-${hiddenRow.event}-inline-post-${hiddenIdx}`}>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 whitespace-nowrap">{hiddenRow.date}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1">{hiddenRow.event}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1">{hiddenRow.commission}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">{formatCurrency(hiddenRow.basic)}</td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">
                                              {typeof hiddenRow.gradePay === "number" ? formatCurrency(hiddenRow.gradePay) : "-"}
                                            </td>
                                            <td className="border-b border-indigo-100 dark:border-indigo-900 px-2 py-1 text-right">
                                              {formatCurrency(
                                                hiddenRow.total ??
                                                  (typeof hiddenRow.gradePay === "number"
                                                    ? hiddenRow.basic + hiddenRow.gradePay
                                                    : hiddenRow.basic)
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </details>
                              </td>
                            </tr>
                          ))}

                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {/* Debug panel removed */}
        </section>
      </div>
    </article>
  );
}
