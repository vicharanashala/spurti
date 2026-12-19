import cron from 'node-cron';
import { Course } from '../models/Course.js';
import { weekWindow, previousWeekWindow, seasonWindow } from '../utils/timeWindows.js';
import { runWeeklyReset, runSeasonEnd } from '../services/leaderboard.js';

// Hourly rollover check. Each course finalizes its own week/season the first hour after its
// local Monday 00:00 / month start — detected by comparing the current key against the last
// one the scheduler recorded. First sighting just records the key (no retroactive reset).
async function tick() {
  const now = new Date();
  const courses = await Course.find({ status: 'active' }).select('timezone leagueState settings').lean();
  for (const course of courses) {
    const week = weekWindow(now, course.timezone);
    const season = seasonWindow(now, course.timezone);
    const state = course.leagueState ?? {};
    const set = {};

    if (!state.lastWeekKey) {
      set['leagueState.lastWeekKey'] = week.key;
    } else if (state.lastWeekKey !== week.key) {
      try {
        await runWeeklyReset(course, previousWeekWindow(now, course.timezone));
      } catch (e) {
        console.error('[scheduler] weekly reset failed', course._id, e.message);
      }
      set['leagueState.lastWeekKey'] = week.key;
    }

    if (!state.lastSeasonKey) {
      set['leagueState.lastSeasonKey'] = season.key;
    } else if (state.lastSeasonKey !== season.key) {
      try {
        // Reward the just-ended season: its window runs from the previous month's start up to
        // this month's start (the first hour after local month rollover), keyed by the recorded
        // previous season key for idempotency. Passing the whole window — not a 1ms slice — so
        // the top performers of the ended season are actually scored.
        const prevSeason = seasonWindow(new Date(season.start.getTime() - 1), course.timezone);
        await runSeasonEnd(course, { start: prevSeason.start, end: season.start, key: state.lastSeasonKey });
      } catch (e) {
        console.error('[scheduler] season end failed', course._id, e.message);
      }
      set['leagueState.lastSeasonKey'] = season.key;
    }

    if (Object.keys(set).length) await Course.updateOne({ _id: course._id }, { $set: set });
  }
}

export function startScheduler() {
  // Top of every hour.
  cron.schedule('0 * * * *', () => {
    tick().catch((e) => console.error('[scheduler] tick failed', e.message));
  });
  // Initialise keys shortly after boot so the first real rollover is detected.
  setTimeout(() => tick().catch(() => {}), 3000);
  console.log('✔ leaderboard scheduler started (hourly)');
}
