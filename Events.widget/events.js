// Reads Calendar events as JSON.
//   osascript -l JavaScript events.js <daysBack> <daysForward>
//   osascript -l JavaScript events.js abs <fromMs> <toMs>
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

  var sh = Application.currentApplication();
  sh.includeStandardAdditions = true;

  // Calendar colors: JXA often returns zeros, plain AppleScript is reliable.
  var colors = {};
  try {
    var lines = [
      'tell application "Calendar"',
      'set o to ""',
      'repeat with c in calendars',
      'set k to color of c',
      'set o to o & (name of c) & "|" & (item 1 of k) & "|" & (item 2 of k) & "|" & (item 3 of k) & linefeed',
      'end repeat',
      'return o',
      'end tell'
    ];
    var out = sh.doShellScript("osascript " + lines.map(function (l) { return "-e '" + l + "'"; }).join(" "));
    out.split(/\r|\n/).forEach(function (line) {
      var p = line.split("|");
      if (p.length < 4) return;
      var rgb = [p[1], p[2], p[3]].map(function (v) {
        var n = Math.round(parseInt(v, 10) / 257);
        return Math.max(0, Math.min(255, n));
      });
      if (rgb.some(isNaN) || (rgb[0] + rgb[1] + rgb[2]) === 0) return;
      colors[p[0]] = "#" + rgb.map(function (n) {
        return (n < 16 ? "0" : "") + n.toString(16);
      }).join("");
    });
  } catch (e) {}

  var app = Application("Calendar");
  var result = [];
  app.calendars().forEach(function (cal) {
    var name = cal.name();
    try {
      var evs = cal.events.whose({
        _and: [{ startDate: { ">=": from } }, { startDate: { "<": to } }]
      });
      var titles = evs.summary();
      var starts = evs.startDate();
      var ends = evs.endDate();
      var allDay = [];
      try { allDay = evs.alldayEvent(); } catch (e) {}
      titles.forEach(function (t, i) {
        result.push({
          name: t,
          calendar: name,
          color: colors[name] || null,
          allDay: !!allDay[i],
          start: starts[i].getTime(),
          end: ends[i].getTime()
        });
      });
    } catch (e) {}
  });

  result.sort(function (a, b) { return a.start - b.start; });
  return JSON.stringify({ from: from.getTime(), to: to.getTime(), events: result });
}