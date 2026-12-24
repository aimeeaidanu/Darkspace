/** Dates are epoch milliseconds, or null when Brightspace sends none. */
export type Timestamp = number | null;

export interface Term {
  /** The six digits from the course code, e.g. "202710". */
  code: string;
  /** e.g. "Fall 2026". */
  label: string;
}

export interface Course {
  id: number;
  name: string;
  code: string;
  /** Null when the code does not look like a West Lafayette course ("wl.YYYYTT."). */
  term: Term | null;
  startDate: Timestamp;
  endDate: Timestamp;
  canAccess: boolean;
}

export interface CourseList {
  courses: Course[];
  /** True when a later page of enrollments failed, so some courses may be missing. */
  incomplete: boolean;
}

export type GradeKind = 'category' | 'numeric' | 'text' | 'calculated' | 'other';

export interface GradeItem {
  /** Brightspace's id for the grade item. Missing in some responses. */
  id: string | null;
  name: string;
  kind: GradeKind;
  points: number | null;
  maxPoints: number | null;
  weighted: number | null;
  maxWeighted: number | null;
  /** The grade exactly as Brightspace displays it. */
  displayed: string | null;
}

/** Which grade items belong together, as set up by the instructor. */
export interface GradeCategory {
  id: string | null;
  name: string;
  itemIds: string[];
}

/** Only ever built from Brightspace's own final-grade response, never calculated. */
export interface FinalGrade {
  displayed: string | null;
  points: number | null;
  maxPoints: number | null;
}

export interface Assignment {
  id: number;
  name: string;
  dueDate: Timestamp;
  opensAt: Timestamp;
  closesAt: Timestamp;
}

export interface Announcement {
  id: number;
  title: string;
  /** Untrusted. Must be sanitized before it is rendered. */
  html: string;
  text: string;
  date: Timestamp;
}

export interface Topic {
  id: number;
  title: string;
  url: string | null;
  kind: 'file' | 'link' | 'other';
  unread: boolean;
}

export interface Module {
  title: string;
  modules: Module[];
  topics: Topic[];
}
