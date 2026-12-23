/*
 * Invented data. Nothing here came from a real Brightspace account: course names,
 * people, ids and grades are all made up. Keep it that way.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export interface Fixtures {
  versions: unknown;
  /** Enrollment items, in server order. */
  enrollments: Record<string, unknown>[];
  /** Keyed by "{courseId}/{path}", e.g. "9001/news/". A missing key means 404. */
  course: Record<string, unknown>;
}

export const COURSE = { robotics: 9001, ocean: 9002, poetry: 9003, upcoming: 9004, past: 9005, olderPast: 9006, merged: 9007 };

export function enrollment(
  id: number,
  name: string,
  code: string,
  access: { start?: number | null; end?: number | null; canAccess?: boolean } = {},
  type = { Id: 3, Code: 'Course Offering' },
): Record<string, unknown> {
  const iso = (value: number | null | undefined) => (value == null ? null : new Date(value).toISOString());
  return {
    OrgUnit: { Id: id, Type: type, Name: name, Code: code, HomeUrl: `https://purdue.brightspace.com/d2l/home/${id}` },
    Access: { CanAccess: access.canAccess ?? true, StartDate: iso(access.start), EndDate: iso(access.end), LastAccessed: null },
  };
}

export function createFixtures(now: number): Fixtures {
  const at = (offset: number) => new Date(now + offset).toISOString();
  const folder = (Id: number, Name: string, due: number | null, extra: object = {}) => ({
    Id,
    Name,
    DueDate: due === null ? null : at(due),
    IsHidden: false,
    GradeItemId: null,
    Availability: null,
    ...extra,
  });
  const news = (Id: number, Title: string, Html: string, start: number, extra: object = {}) => ({
    Id,
    Title,
    Body: { Text: Html.replace(/<[^>]*>/g, ''), Html },
    StartDate: at(start),
    IsHidden: false,
    IsPublished: true,
    ...extra,
  });
  let gradeId = 3000;
  const points = (name: string, got: number | null, max: number, displayed: string, type = 1) => ({
    GradeObjectIdentifier: String(++gradeId),
    GradeObjectName: name,
    GradeObjectType: type,
    PointsNumerator: got,
    PointsDenominator: max,
    WeightedNumerator: got === null ? null : got / 10,
    WeightedDenominator: max / 10,
    DisplayedGrade: displayed,
  });
  const robotics = {
    homework: points('Homework', 47, 60, '78.3 %', 9),
    first: points('Homework 1: Name your robot', 19, 20, '95 %'),
    second: points('Homework 2: Wheels vs. legs', 28, 40, '70 %'),
    third: points('Homework 3: Emergency stop', null, 40, ''),
    notebook: { GradeObjectIdentifier: '3900', GradeObjectName: 'Lab notebook', GradeObjectType: 4, DisplayedGrade: 'Complete' },
  };
  const topic = (TopicId: number, Title: string, extra: object = {}) => ({
    TopicId,
    Title,
    Url: `/content/enforced/made-up/${TopicId}.pdf`,
    TypeIdentifier: 'File',
    Unread: false,
    IsHidden: false,
    ...extra,
  });

  return {
    versions: [
      { ProductCode: 'le', LatestVersion: '1.101', SupportedVersions: ['1.100', '1.101'] },
      { ProductCode: 'lp', LatestVersion: '1.65', SupportedVersions: ['1.64', '1.65'] },
    ],
    enrollments: [
      enrollment(1, 'Made-Up University', 'org', {}, { Id: 1, Code: 'Organization' }),
      enrollment(COURSE.robotics, 'Fall 2026 ROBO 10100-001 LEC Imaginary Robotics', 'wl.202710.ROBO.10100.001', {
        start: now - 90 * DAY,
        end: now + 14 * DAY,
      }),
      enrollment(COURSE.ocean, 'Fall 2026 OCN 20500-002 LEC Tides of Invented Seas', 'wl.202710.OCN.20500.002', {
        start: now - 90 * DAY,
        end: now + 14 * DAY,
      }),
      enrollment(COURSE.poetry, 'Fall 2026 POEM 30000-001 SEM Verse Without Rhyme', 'wl.202710.POEM.30000.001'),
      // Named the way Purdue names combined sections.
      enrollment(COURSE.merged, 'Fall 2026 - PUZL 10100 - Merge', 'wl.202710.PUZL.10100.MERGE', { end: now + 14 * DAY }),
      enrollment(8001, 'Pretend Lab Safety Training', 'training.lab-safety'),
      enrollment(COURSE.upcoming, 'Spring 2027 GEO 11000-003 LEC Maps of Nowhere', 'wl.202720.GEO.11000.003', {
        start: now + 20 * DAY,
        end: now + 140 * DAY,
        canAccess: false,
      }),
      enrollment(COURSE.past, 'Spring 2026 CHEF 12000-001 LAB Theoretical Soup', 'wl.202620.CHEF.12000.001', {
        start: now - 340 * DAY,
        end: now - 200 * DAY,
      }),
      enrollment(COURSE.olderPast, 'Fall 2025 ASTR 26000-001 LEC Fictional Stars', 'wl.202610.ASTR.26000.001', {
        start: now - 480 * DAY,
        end: now - 360 * DAY,
      }),
    ],
    course: {
      // Robotics: everything works.
      [`${COURSE.robotics}/grades/values/myGradeValues/`]: [
        robotics.homework,
        robotics.first,
        robotics.second,
        robotics.third,
        robotics.notebook,
      ],
      [`${COURSE.robotics}/grades/categories/`]: [
        {
          Id: Number(robotics.homework.GradeObjectIdentifier),
          Name: 'Homework',
          Grades: [robotics.first, robotics.second, robotics.third].map((item) => ({ Id: Number(item.GradeObjectIdentifier) })),
        },
        { Id: 3901, Name: 'Participation', Grades: [{ Id: 3900 }] },
      ],
      [`${COURSE.robotics}/grades/final/values/myGradeValue`]: points('Final Calculated Grade', 88, 100, '88 %', 7),
      [`${COURSE.robotics}/dropbox/folders/`]: [
        folder(501, 'Homework 3: Emergency stop', 3 * HOUR),
        folder(502, 'Project milestone: it moves', 2 * DAY, { Availability: { StartDate: at(-DAY), EndDate: at(3 * DAY) } }),
        folder(503, 'Homework 1: Name your robot', -40 * DAY),
        folder(504, 'Hidden instructor test folder', DAY, { IsHidden: true }),
        folder(505, 'Optional reflection', null),
      ],
      [`${COURSE.robotics}/news/`]: [
        news(601, 'Welcome to Imaginary Robotics', '<p>Bring a <strong>fictional</strong> robot to the first class.</p>', -80 * DAY),
        news(
          602,
          'Milestone demo schedule',
          [
            '<h2>Demo order</h2><ul><li>Team Cog</li><li>Team Sprocket</li></ul>',
            '<p>Slides are on <a href="https://example.com/slides">the example site</a>, ',
            'and the rubric is <a href="/d2l/le/content/9001/viewContent/701/View">in Content</a>.</p>',
            // Hostile markup, so every sanitizer path is exercised end to end.
            '<script>window.__pwned = true</script><img src="https://tracker.example/pixel.gif" onerror="window.__pwned = true" alt="Track map">',
            '<p><a href="javascript:window.__pwned = true">Bad link</a></p>',
            '<iframe src="https://tracker.example/frame"></iframe><form action="https://tracker.example/"><input name="password"></form>',
            '<p style="position:fixed;inset:0;background:url(https://tracker.example/css)" onclick="window.__pwned = true">Styled text</p>',
          ].join(''),
          -DAY,
        ),
        news(603, 'Hidden draft', '<p>Should not appear.</p>', -DAY, { IsHidden: true }),
        news(604, 'Unpublished draft', '<p>Should not appear.</p>', -DAY, { IsPublished: false }),
        news(605, 'Scheduled for later', '<p>Should not appear.</p>', 5 * DAY),
      ],
      [`${COURSE.robotics}/content/toc`]: {
        Modules: [
          {
            Title: 'Start here',
            IsHidden: false,
            Modules: [],
            Topics: [topic(701, 'Syllabus'), topic(702, 'Robot safety video', { TypeIdentifier: 'Link', Url: 'https://example.com/video', Unread: true })],
          },
          {
            Title: 'Unit 1: Motion',
            IsHidden: false,
            Topics: [topic(703, 'Unit overview')],
            Modules: [
              {
                Title: 'Week 1',
                IsHidden: false,
                Modules: [],
                Topics: [
                  topic(704, 'Lecture 1: Rolling', { Unread: true }),
                  topic(705, 'Hidden answers', { IsHidden: true }),
                  topic(706, 'Suspicious link', { TypeIdentifier: 'Link', Url: 'javascript:window.__pwned = true' }),
                ],
              },
            ],
          },
          { Title: 'Hidden module', IsHidden: true, Modules: [], Topics: [topic(707, 'Hidden topic')] },
        ],
      },

      // Ocean: final grade and grades are missing (404), the rest works.
      [`${COURSE.ocean}/dropbox/folders/`]: [
        folder(511, 'Tide table worksheet', DAY + 2 * HOUR),
        folder(512, 'Field report on a sea that is not there', 6 * DAY),
        folder(513, 'Final essay', 12 * DAY),
      ],
      [`${COURSE.ocean}/news/`]: [news(611, 'No class Friday', '<p>The tide is out.</p>', -3 * DAY)],
      [`${COURSE.ocean}/content/toc`]: { Modules: [] },

      // Poetry: the dropbox tool is turned off (404).
      [`${COURSE.poetry}/grades/values/myGradeValues/`]: [],
      [`${COURSE.poetry}/grades/final/values/myGradeValue`]: points('Final Calculated Grade', 437, 450, '437 / 450', 7),
      [`${COURSE.poetry}/news/`]: [],
      [`${COURSE.poetry}/content/toc`]: { Modules: [] },

      // Puzzles: every category comes first, then every item, and categories aren't shared (404).
      [`${COURSE.merged}/grades/values/myGradeValues/`]: [
        points('Course Agreement', 100, 100, 'A+', 9),
        points('Quizzes', 97.5, 100, 'A+', 9),
        points('Workshop Notes', 14, 15, '14 / 15', 9),
        points('Midterm Exams', 88, 100, 'B+', 9),
        points('Final Exam', 91, 100, 'A-', 9),
        ...[10, 9, 10, 10, 8.5].map((got, index) => points(`Quiz ${index + 1}`, got, 10, got > 9 ? 'A+' : 'B+')),
        ...[5, 4, 5].map((got, index) => points(`Workshop ${index + 1}`, got, 5, `${got} / 5`)),
        points('Course Agreement Form', 1, 1, 'A+'),
        points('Midterm Exam 1', 84, 100, 'B'),
        points('Midterm Exam 2', 92, 100, 'A-'),
        points('Final Exam', 91, 100, 'A-'),
        points('Mystery puzzle', 3, 3, 'A+'),
      ],
      [`${COURSE.merged}/grades/final/values/myGradeValue`]: points('Final Adjusted Grade', null, 100, 'A-', 8),
      [`${COURSE.merged}/dropbox/folders/`]: [],
      [`${COURSE.merged}/news/`]: [],
      [`${COURSE.merged}/content/toc`]: { Modules: [] },

      [`${COURSE.past}/grades/values/myGradeValues/`]: [points('Soup final', 91, 100, '91 %')],
      [`${COURSE.past}/grades/final/values/myGradeValue`]: points('Final Adjusted Grade', 93, 100, 'A', 8),
      [`${COURSE.past}/dropbox/folders/`]: [folder(521, 'Broth journal', -210 * DAY)],
      [`${COURSE.past}/news/`]: [],
      [`${COURSE.past}/content/toc`]: { Modules: [] },
    },
  };
}
