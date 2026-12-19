## What's Added

### Real-time (Socket.io)
- `server/src/realtime/io.js`: JWT-auth socket server, room tracking, emit helpers
- Events emitted: `sp:changed`, `sp:awarded`, `reward:redeemed`, `leaderboard:reset`, `leaderboard:season-end`, `notification`
- Wired into: `ledger.js` (postTransaction), `redemption.js`, `leaderboard.js`
- `client/src/lib/socket.js`: connect, event listeners, room join/leave
- `client/src/realtime/NotificationContext.jsx`: in-app notification provider
- `client/src/realtime/useSocket.js`: `useSocketEvent`, `useSpChanged` hooks
- `client/src/pages/CourseDetail.jsx`: `StudentSp` now listens to live SP updates

### Admin Analytics
- `GET /api/admin/analytics?days=30`: total users (by role), courses count, SP flow (earned/spent/net), redemptions by status
- Added `analyticsSchema` validator and `getAnalytics` controller

### Fixes
- Dropdown `bg-transparent` caused invisible text in dark mode — fixed in `StudentGoals.jsx`, `CourseDetail.jsx`, `SpandanConnector.jsx`, `TeacherActivities.jsx`
- Removed seed reward `Shout-out in class`

### What Reviewer Should Check
1. **Run server**: `node src/server.js` (MongoDB must be running)
2. **Run seed**: `node src/seed/seed.js` (if first time)
3. **Test real-time**:
   - Open two tabs: one as teacher, one as student
   - Teacher: go to Members tab → click "+ award" → award SP
   - Student: SP balance should update live (no refresh needed)
4. **Test admin analytics**: login as admin → visit endpoint `http://localhost:4000/api/admin/analytics?days=7`
5. **Check dark mode dropdowns**: open any select dropdown in dark theme — text should be visible
