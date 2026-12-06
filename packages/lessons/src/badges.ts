// Badges, worked out from what a learner has done each time they are asked
// for. Nothing is awarded and stored, so a badge cannot be missed by a write
// that failed. The engine is Fullstack Wolfpack's `core/achievements.ts`; the
// badges are Poop Lessons' own.

/** What the badges are worked out from. The server counts it. */
export interface LearnerStats {
  lessonsCompleted: number;
  coursesCompleted: number;
  bestStreak: number;
  /** Lessons finished with every scored question right. */
  perfectLessons: number;
  reviewsDone: number;
  level: number;
}

export interface BadgeDefinition {
  slug: string;
  name: string;
  description: string;
  /** Which number of the stats it counts. "joined" counts nothing: whoever is here has it. */
  counts: keyof LearnerStats | 'joined';
  target: number;
}

export const BADGES: readonly BadgeDefinition[] = [
  // Everybody starts with one, so nobody's first look at their badges is a wall of grey.
  { slug: 'took-a-seat', name: 'Took a seat', description: 'Join Poop Lessons.', counts: 'joined', target: 1 },
  { slug: 'first-flush', name: 'First flush', description: 'Finish your first lesson.', counts: 'lessonsCompleted', target: 1 },
  { slug: 'frequent-sitter', name: 'Frequent sitter', description: 'Finish 10 lessons.', counts: 'lessonsCompleted', target: 10 },
  { slug: 'throne-room', name: 'Throne room', description: 'Finish 50 lessons.', counts: 'lessonsCompleted', target: 50 },
  { slug: 'regular', name: 'Regular', description: 'Learn 3 days in a row.', counts: 'bestStreak', target: 3 },
  { slug: 'like-clockwork', name: 'Like clockwork', description: 'Learn 7 days in a row.', counts: 'bestStreak', target: 7 },
  { slug: 'iron-constitution', name: 'Iron constitution', description: 'Learn 30 days in a row.', counts: 'bestStreak', target: 30 },
  { slug: 'clean-sweep', name: 'Clean sweep', description: 'Get every question right in a lesson.', counts: 'perfectLessons', target: 1 },
  { slug: 'spotless', name: 'Spotless', description: 'Get every question right in 10 lessons.', counts: 'perfectLessons', target: 10 },
  { slug: 'full-roll', name: 'Full roll', description: 'Finish a whole course.', counts: 'coursesCompleted', target: 1 },
  { slug: 'bulk-pack', name: 'Bulk pack', description: 'Finish 3 courses.', counts: 'coursesCompleted', target: 3 },
  { slug: 'double-ply', name: 'Double ply', description: 'Answer 25 review questions.', counts: 'reviewsDone', target: 25 },
  { slug: 'well-read', name: 'Well read', description: 'Reach level 5.', counts: 'level', target: 5 },
];

export type BadgeStatus = 'locked' | 'in_progress' | 'earned';

export interface Badge {
  slug: string;
  name: string;
  description: string;
  status: BadgeStatus;
  current: number;
  target: number;
}

export function evaluateBadges(stats: LearnerStats, definitions: readonly BadgeDefinition[] = BADGES): Badge[] {
  return definitions.map(({ slug, name, description, counts, target }) => {
    const current = Math.max(0, Math.min(counts === 'joined' ? 1 : stats[counts], target));
    const status: BadgeStatus = current >= target ? 'earned' : current > 0 ? 'in_progress' : 'locked';
    return { slug, name, description, status, current, target };
  });
}

/** The badges a learner has now that they had not before, for saying so when a lesson ends. */
export function newlyEarned(before: LearnerStats, after: LearnerStats): Badge[] {
  const had = new Set(
    evaluateBadges(before)
      .filter((badge) => badge.status === 'earned')
      .map((badge) => badge.slug),
  );
  return evaluateBadges(after).filter((badge) => badge.status === 'earned' && !had.has(badge.slug));
}
