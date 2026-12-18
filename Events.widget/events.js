// Reads Calendar events through EventKit without opening the Calendar app.
//   osascript -l JavaScript events.js <daysBack> <daysForward>
//   osascript -l JavaScript events.js abs <fromMs> <toMs>
ObjC.import("EventKit");
ObjC.import("Foundation");

function run(argv) {
  var from, to;
  if (argv[0] === "abs") {
    from = new Date(parseInt(argv[1], 10));
    to = new Date(parseInt(argv[2], 10));
  } else {
    var back = parseInt(argv[0], 10);
    var fwd = parseInt(argv[1], 10);
    if (isNaN(back)) back = 7;
    if (isNaN(fwd)) fwd = 14;
    from = new Date();
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - back);
    to = new Date();
    to.setHours(0, 0, 0, 0);
    to.setDate(to.getDate() + fwd + 1);
  }

  var store = $.EKEventStore.alloc.init;
  var granted = false;
  var accessError = null;
  var onAccess = function (allowed, error) {
    granted = allowed;
    if (error) accessError = error.localizedDescription.js;
  };
  if ($.NSProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 14) {
    store.requestFullAccessToEventsWithCompletion(onAccess);
  } else {
    store.requestAccessToEntityTypeCompletion($.EKEntityTypeEvent, onAccess);
  }

  var runLoop = $.NSRunLoop.currentRunLoop;
  var accessDeadline = Date.now() + 20000;
  while (!granted && !accessError && Date.now() < accessDeadline) {
    runLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.2));
  }
  if (!granted) throw new Error(accessError || "Timed out requesting Calendar access");

  var predicate = store.predicateForEventsWithStartDateEndDateCalendars(
    $.NSDate.dateWithTimeIntervalSince1970(from.getTime() / 1000),
    $.NSDate.dateWithTimeIntervalSince1970(to.getTime() / 1000),
    null
  );
  var events = store.eventsMatchingPredicate(predicate);
  var result = [];
  for (var i = 0; i < events.count; i++) {
    var event = events.objectAtIndex(i);
    result.push({
      name: event.title.js || "Untitled",
      calendar: event.calendar.title.js || "Calendar",
      color: null,
      allDay: !!event.isAllDay,
      start: event.startDate.timeIntervalSince1970 * 1000,
      end: event.endDate.timeIntervalSince1970 * 1000
    });
  }

  result.sort(function (a, b) { return a.start - b.start; });
  return JSON.stringify({ from: from.getTime(), to: to.getTime(), events: result });
}
