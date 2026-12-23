import type { Timestamp } from '@darkspace/core';

export interface GradescopeCourse {
  id: string;
  /** e.g. "PUZL 101". */
  name: string;
  /** Whatever else the course box says, often the full title. */
  detail: string;
}

export interface GradescopeAssignment {
  /** Tells assignments of one course apart. Rows can lack an id, so this is their position. */
  key: string;
  name: string;
  /** Exactly what Gradescope shows, e.g. "No Submission" or "9.5 / 10.0". */
  status: string;
  dueDate: Timestamp;
  /** The assignment, or its course when Gradescope doesn't link the assignment. */
  url: string;
}
