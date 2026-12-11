import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../code.js", import.meta.url), "utf8");
const time = (hour, minute = 0, day = 10) => new Date(2026, 11, day, hour, minute);
const now = time(10, 5);

class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [now.getTime()]));
  }
}

function event(title, { start = time(9, 45), end = time(10, 30), allDay = false, guest = "YES" } = {}) {
  return {
    getTitle: () => title,
    getStartTime: () => start,
    getEndTime: () => end,
    isAllDayEvent: () => allDay,
    getMyStatus: () => guest,
  };
}

function runMain(events) {
  const requests = [];
  const calendar = {
    getEvents(start, end) {
      assert.equal(start.getTime(), time(0).getTime());
      assert.equal(end.getTime(), time(23, 59).getTime());
      return events;
    },
  };
  runInNewContext(code + "\nmain();", {
    Date: FixedDate,
    CalendarApp: {
      getId: () => "default",
      getCalendarById: () => calendar,
      getDefaultCalendar: () => calendar,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty(name) {
          assert.equal(name, "SLACK_BOT_TOKEN");
          return "fake-token";
        },
      }),
    },
    UrlFetchApp: {
      fetch(url, options) {
        assert.equal(url, "https://slack.com/api/users.profile.set");
        assert.equal(options.method.toLowerCase(), "post");
        requests.push(JSON.parse(options.payload));
      },
    },
  });
  assert.equal(requests.length, 1);
  return requests[0].profile;
}

const vacation = event("有給", { start: time(0), end: time(0, 0, 11), allDay: true });

test("a running meeting takes priority over an all-day event", () => {
  assert.deepEqual(runMain([vacation, event("定例会議")]), {
    status_text: "定例会議（9:45〜10:30）",
    status_emoji: ":speech_balloon:",
  });
});

test("declined, tentative, unanswered, and longer-than-one-day events are skipped", () => {
  const ignored = [
    event("辞退した会議", { guest: "NO" }),
    event("未確定の会議", { guest: "MAYBE" }),
    event("未回答の会議", { guest: "INVITED" }),
    event("長時間の会議", { start: time(8, 0, 9) }),
  ];
  assert.deepEqual(runMain([...ignored, vacation]), {
    status_text: "有給（0:00〜0:00）",
    status_emoji: ":palm_tree:",
  });
});

test("a one-on-one uses the meeting emoji", () => {
  assert.equal(runMain([event("1on1")]).status_emoji, ":speech_balloon:");
});

test("breaks, travel and off-hours use the away emoji", () => {
  for (const title of ["昼休憩", "会議室へ移動", "業務時間外"]) {
    assert.deepEqual(runMain([event(title)]), {
      status_text: `${title}（9:45〜10:30）`,
      status_emoji: ":door:",
    });
  }
});

test("time off takes precedence over meeting keywords", () => {
  assert.equal(runMain([event("夏季休暇（定例会議は欠席）")]).status_emoji, ":palm_tree:");
});

test("ordinary work and other events use the calendar emoji", () => {
  for (const title of ["資料作成", "合宿", "イベント"]) {
    assert.deepEqual(runMain([event(title)]), {
      status_text: `${title}（9:45〜10:30）`,
      status_emoji: ":calendar:",
    });
  }
});

test("no current events clears the Slack status", () => {
  const events = [
    event("終了した会議", { end: time(10, 4) }),
    event("もうすぐ会議", { start: time(10, 6) }),
  ];
  assert.deepEqual(runMain(events), { status_text: "", status_emoji: "" });
});
