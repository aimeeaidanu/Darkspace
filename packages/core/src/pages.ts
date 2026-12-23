/** Links to the real Brightspace pages, for anything this read-only app can't do. */
export const BRIGHTSPACE_ORIGIN = 'https://purdue.brightspace.com';

export const pages = {
  home: () => `${BRIGHTSPACE_ORIGIN}/d2l/home`,
  course: (courseId: number) => `${BRIGHTSPACE_ORIGIN}/d2l/home/${courseId}`,
  grades: (courseId: number) => `${BRIGHTSPACE_ORIGIN}/d2l/lms/grades/my_grades/main.d2l?ou=${courseId}`,
  quizzes: (courseId: number) => `${BRIGHTSPACE_ORIGIN}/d2l/lms/quizzing/user/quizzes_list.d2l?ou=${courseId}`,
  assignment: (courseId: number, folderId: number) =>
    `${BRIGHTSPACE_ORIGIN}/d2l/lms/dropbox/user/folder_submit_files.d2l?db=${folderId}&grpid=0&isprv=0&bp=0&ou=${courseId}`,
  announcement: (courseId: number, newsId: number) => `${BRIGHTSPACE_ORIGIN}/d2l/le/news/${courseId}/${newsId}/view`,
  topic: (courseId: number, topicId: number) =>
    `${BRIGHTSPACE_ORIGIN}/d2l/le/content/${courseId}/viewContent/${topicId}/View`,
};
