import type { CourseSummary, Me } from '@pooplessons/lessons';

/** A course as a row of squares: done, the one you are on, and the ones to come. */
export function Squares({ course }: { course: CourseSummary }) {
  return (
    <span className="squares" aria-hidden="true">
      {Array.from({ length: course.lessonsTotal }, (_, index) => (
        <i key={index} data-state={index < course.lessonsCompleted ? 'done' : index === course.lessonsCompleted ? 'here' : undefined} />
      ))}
    </span>
  );
}

/** The course to carry on with, and one button to do it. */
export function Continue({ course }: { course: CourseSummary }) {
  return (
    <section className="sheet stack continue" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
      <p className="note">Pick up where you left off</p>
      <h1>{course.title}</h1>
      <Squares course={course} />
      <div>
        <a className="button go" href={`/learn/?lesson=${course.nextLessonId}`}>
          Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal} &rarr;
        </a>
      </div>
    </section>
  );
}

/** Questions that are due to come back, when there are any. */
export function ReviewDue({ me }: { me: Me }) {
  if (me.reviewsDue === 0) return null;
  return (
    <a className="sheet course-card" href="/review/">
      <h3>
        {me.reviewsDue} {me.reviewsDue === 1 ? 'question is' : 'questions are'} due to come back
      </h3>
      <span className="tag" data-tone="next">
        Review now
      </span>
      <span className="note">A minute of review is how the last lessons stick.</span>
    </a>
  );
}

/** Every course, one to a row, on one roll of paper. */
export function CourseRoll({ courses, me }: { courses: CourseSummary[]; me: Me }) {
  return (
    <div className="roll">
      <h2 className="roll-head">Your courses</h2>
      {courses.map((course) => (
        <div key={course.id} className="course-card">
          <h3>
            <a href={course.nextLessonId ? `/learn/?lesson=${course.nextLessonId}` : `/course/?id=${course.id}`}>{course.title}</a>
          </h3>
          {course.nextLessonId ? (
            <span className="tag" data-tone="next">
              Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal}
            </span>
          ) : (
            <span className="tag" data-tone="good">
              Finished
            </span>
          )}
          <Squares course={course} />
          <a className="note" href={`/course/?id=${course.id}`}>
            All lessons
          </a>
        </div>
      ))}
      {me.courseLimit !== null && (
        <p className="note roll-foot">
          {me.coursesUnderWay} of {me.courseLimit} free courses under way.
        </p>
      )}
    </div>
  );
}
