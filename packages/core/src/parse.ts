import { termFromCode } from './courses.ts';
import { ApiError } from './http.ts';
import type {
  Announcement,
  Assignment,
  Course,
  FinalGrade,
  GradeCategory,
  GradeItem,
  GradeKind,
  Module,
  Timestamp,
  Topic,
} from './types.ts';

/*
 * Turns raw responses into our own types. A response with the wrong overall shape
 * throws; a single odd field or entry is tolerated so it cannot hide the rest.
 */

type Raw = Record<string, unknown>;

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function object(value: unknown): Raw {
  return isObject(value) ? value : {};
}

function requireObject(value: unknown): Raw {
  if (!isObject(value)) throw new ApiError('bad-response');
  return value;
}

function requireObjects(value: unknown): Raw[] {
  if (!Array.isArray(value)) throw new ApiError('bad-response');
  return value.filter(isObject);
}

function objects(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function id(value: unknown): number | null {
  const parsed = typeof value === 'string' && value !== '' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Ids that are only compared, never put in a URL. The API sends them as text or numbers. */
function identifier(value: unknown): string | null {
  return typeof value === 'number' || (typeof value === 'string' && value !== '') ? String(value) : null;
}

function date(value: unknown): Timestamp {
  const parsed = Date.parse(string(value));
  return Number.isNaN(parsed) ? null : parsed;
}

function present<T>(value: T | null): value is T {
  return value !== null;
}

export interface EnrollmentPage {
  courses: Course[];
  nextBookmark: string | null;
}

const COURSE_OFFERING = 3;

export function parseEnrollments(raw: unknown): EnrollmentPage {
  const page = requireObject(raw);
  const paging = object(page.PagingInfo);
  const bookmark = paging.Bookmark;
  const hasMore = paging.HasMoreItems === true && (typeof bookmark === 'string' || typeof bookmark === 'number');

  return {
    courses: requireObjects(page.Items).map(parseCourse).filter(present),
    nextBookmark: hasMore && bookmark !== '' ? String(bookmark) : null,
  };
}

function parseCourse(item: Raw): Course | null {
  const unit = object(item.OrgUnit);
  const access = object(item.Access);
  const courseId = id(unit.Id);
  // Checked here as well as in the query string, in case the server ignores the filter.
  if (courseId === null || id(object(unit.Type).Id) !== COURSE_OFFERING) return null;

  const code = string(unit.Code);
  return {
    id: courseId,
    name: string(unit.Name) || code || `Course ${courseId}`,
    code,
    term: termFromCode(code),
    startDate: date(access.StartDate),
    endDate: date(access.EndDate),
    canAccess: access.CanAccess !== false,
  };
}

const GRADE_KINDS: Record<number, GradeKind> = {
  1: 'numeric',
  4: 'text',
  5: 'calculated',
  6: 'calculated', // A formula.
  9: 'category',
};

export function parseGrades(raw: unknown): GradeItem[] {
  return requireObjects(raw).map((item) => ({
    id: identifier(item.GradeObjectIdentifier),
    name: string(item.GradeObjectName) || 'Untitled grade',
    kind: GRADE_KINDS[number(item.GradeObjectType) ?? 0] ?? 'other',
    points: number(item.PointsNumerator),
    maxPoints: number(item.PointsDenominator),
    weighted: number(item.WeightedNumerator),
    maxWeighted: number(item.WeightedDenominator),
    displayed: string(item.DisplayedGrade).trim() || null,
  }));
}

export function parseGradeCategories(raw: unknown): GradeCategory[] {
  return requireObjects(raw).map((category) => ({
    id: identifier(category.Id),
    name: string(category.Name) || 'Untitled category',
    itemIds: objects(category.Grades)
      .map((item) => identifier(item.Id))
      .filter(present),
  }));
}

/** Null when the response carries no actual grade. */
export function parseFinalGrade(raw: unknown): FinalGrade | null {
  if (raw === null) return null;
  const item = requireObject(raw);
  const grade: FinalGrade = {
    displayed: string(item.DisplayedGrade).trim() || null,
    points: number(item.PointsNumerator),
    maxPoints: number(item.PointsDenominator),
  };
  return grade.displayed === null && grade.points === null ? null : grade;
}

export function parseAssignments(raw: unknown): Assignment[] {
  return requireObjects(raw)
    .filter((folder) => folder.IsHidden !== true)
    .map((folder): Assignment | null => {
      const folderId = id(folder.Id);
      if (folderId === null) return null;
      const availability = object(folder.Availability);
      return {
        id: folderId,
        name: string(folder.Name) || 'Untitled assignment',
        dueDate: date(folder.DueDate),
        opensAt: date(availability.StartDate),
        closesAt: date(availability.EndDate),
      };
    })
    .filter(present);
}

/** Newest first. Drops anything a student should not see yet. */
export function parseAnnouncements(raw: unknown, now: number): Announcement[] {
  return requireObjects(raw)
    .filter((item) => item.IsHidden !== true && item.IsPublished !== false)
    .map((item): Announcement | null => {
      const newsId = id(item.Id);
      if (newsId === null) return null;
      const body = object(item.Body);
      return {
        id: newsId,
        title: string(item.Title) || 'Untitled announcement',
        html: string(body.Html),
        text: string(body.Text),
        date: date(item.StartDate),
      };
    })
    .filter(present)
    .filter((item) => item.date === null || item.date <= now)
    .sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
}

export function parseContent(raw: unknown): Module[] {
  const modules = requireObject(raw).Modules;
  requireObjects(modules);
  return parseModules(modules);
}

function parseModules(raw: unknown): Module[] {
  return objects(raw)
    .filter((item) => item.IsHidden !== true)
    .map((item) => ({
      title: string(item.Title) || 'Untitled module',
      modules: parseModules(item.Modules),
      topics: objects(item.Topics)
        .filter((topic) => topic.IsHidden !== true)
        .map(parseTopic)
        .filter(present),
    }));
}

function parseTopic(topic: Raw): Topic | null {
  const topicId = id(topic.TopicId);
  if (topicId === null) return null;
  const type = string(topic.TypeIdentifier).toLowerCase();
  return {
    id: topicId,
    title: string(topic.Title) || 'Untitled topic',
    url: string(topic.Url) || null,
    kind: type === 'file' || type === 'link' ? type : 'other',
    unread: topic.Unread === true,
  };
}

/** ProductCode -> what the server says it supports. */
export function parseVersions(raw: unknown): Map<string, { latest: string; supported: string[] }> {
  return new Map(
    requireObjects(raw).map((item) => [
      string(item.ProductCode),
      {
        latest: string(item.LatestVersion),
        supported: Array.isArray(item.SupportedVersions) ? item.SupportedVersions.map(String) : [],
      },
    ]),
  );
}
