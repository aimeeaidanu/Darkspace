/*
 * Invented pages. Only the element and class names follow Gradescope: courses, ids, names,
 * dates and scores are all made up. Never paste a real page in here.
 */

const DAY = 24 * 60 * 60 * 1000;

export const GRADESCOPE_COURSE = { robotics: '70001', chess: '70002' };

export interface FixtureRow {
  name: string;
  status: string;
  due?: number | null;
  lateDue?: number;
  /** How Gradescope links the assignment. "none" is a closed one you never submitted. */
  link?: 'submission' | 'button' | 'none';
}

/** Gradescope's own date format, in a fixed UTC-5. */
export function gradescopeDate(time: number): string {
  const local = new Date(Math.floor(time / 1000) * 1000 - 5 * 60 * 60 * 1000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 19)} -0500`;
}

function assignmentRow({ name, status, due = null, lateDue, link = 'submission' }: FixtureRow, index: number, courseId: string) {
  const id = 80001 + index;
  const title = {
    submission: `<a aria-label="View ${name}" href="/courses/${courseId}/assignments/${id}/submissions/${id + 5000}">${name}</a>`,
    button: `<button type="button" data-assignment-id="${id}">${name}</button>`,
    none: name,
  }[link];
  const time = (kind: string, label: string, at: number) =>
    `<time aria-label="${label} sometime" class="submissionTimeChart--${kind}" datetime="${gradescopeDate(at)}">Sometime</time>`;
  const released = Date.UTC(2026, 0, 5);
  const chart = [
    time('releaseDate', 'Released at', released),
    due === null ? '' : time('dueDate', 'Due at', due),
    lateDue === undefined ? '' : time('dueDate', 'Late Due Date at', lateDue),
  ].join('');
  const score = status.includes(' / ');
  return `<tr role="row">
    <th class="table--primaryLink" role="rowheader" scope="row">${title}</th>
    <td class="submissionStatus${status === 'No Submission' ? ' submissionStatus-warning' : ''}">
      <div class="submissionStatus--${score ? 'score' : 'text'}">${status}</div></td>
    <td><div class="submissionTimeChart"><div class="progressBar--caption">${chart}</div></div></td>
    <td class="hidden-column">${gradescopeDate(released)}</td>
    <td class="hidden-column">${due === null ? '' : gradescopeDate(due)}</td>
  </tr>`;
}

export function coursePage(rows: FixtureRow[], courseId = GRADESCOPE_COURSE.robotics): string {
  return `<!DOCTYPE html><html><body><table class="table" id="assignments-student-table">
    <thead><tr><th>Name</th><th>Status</th>
      <th><div><span>Released</span><span>Due (<abbr title="Eastern">EST</abbr>)</span></div></th>
      <th class="table--hiddenColumn">Release Date</th><th class="table--hiddenColumn">Due Date</th></tr></thead>
    <tbody>${rows.map((row, index) => assignmentRow(row, index, courseId)).join('')}</tbody></table></body></html>`;
}

export function accountPage(): string {
  const box = (id: string, name: string, title: string) =>
    `<a class="courseBox " href="/courses/${id}"><h3 class="courseBox--shortname" title="${name}">${name}</h3>
      <div class="courseBox--name" title="${title}">${title}</div><div class="courseBadgeContainer"></div>
      <div class="courseBox--assignments"><div class="left">3 assignments</div></div></a>`;
  return `<!DOCTYPE html><html><body><div class="courseList">
    <h2 class="courseList--term">Fall 2026</h2>
    <div class="courseList--coursesForTerm">
      ${box(GRADESCOPE_COURSE.robotics, 'ROBO 101', 'Pretend Robotics')}
      ${box(GRADESCOPE_COURSE.chess, 'CHESS 200', 'Imaginary Openings')}
      <button class="courseBox courseBox-new" type="button"><span class="courseBox--buttonLabel">Add course</span></button></div>
    <h2 class="courseList--term">Spring 2026</h2>
    <div class="courseList--coursesForTerm">${box('60001', 'OLD 100', 'Last Term')}</div>
  </div></body></html>`;
}

export const loginPage = `<!DOCTYPE html><html><body><h1>Pretend Gradescope login</h1>
  <form action="/login" method="post"><input type="password"></form></body></html>`;

/** Path -> page. "Homework 3" also exists in the made-up Brightspace robotics course. */
export function createGradescopePages(now: number): Record<string, string> {
  return {
    '/account': accountPage(),
    [`/courses/${GRADESCOPE_COURSE.robotics}`]: coursePage([
      { name: 'Homework 3 - Emergency Stop', status: 'Submitted', due: now + 2 * DAY },
      { name: 'Sensor lab', status: 'No Submission', due: now + 3 * DAY, link: 'button' },
      { name: 'Motor quiz', status: '9.5 / 10.0', due: now - 9 * DAY },
      { name: 'Missed worksheet', status: 'No Submission', due: now - 4 * DAY, link: 'none' },
    ]),
    [`/courses/${GRADESCOPE_COURSE.chess}`]: coursePage(
      [{ name: 'Rook endgames', status: 'No Submission', due: now + 5 * DAY, link: 'button' }],
      GRADESCOPE_COURSE.chess,
    ),
  };
}
