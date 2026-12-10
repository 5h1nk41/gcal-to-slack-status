const MAX_EVENT_DURATION_MS = 24 * 60 * 60 * 1000;
const INACTIVE_GUEST_STATUSES = ["NO", "MAYBE", "INVITED"];

const STATUS_EMOJI_RULES = [
  [/定例|MTG|ミーティング|会議|チェックイン/, ":meet:"],
  [/作業|調査|処理|業務|設計|構築|準備|作成|情報収集|対応|棚卸し|Schedule|Check/, ":computer:"],
  [/休憩|昼休憩/, ":coffee:"],
  [/退勤|業務時間外|早退|外出/, ":exit:"],
  [/移動|通勤/, ":bus:"],
  [/公休|有給|時期指定休暇|夏季休暇|冬季休暇|長期休暇/, ":palm_tree:"],
  [/お産|合宿/, ":いちごそば:"],
];

function main() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const startOfDay = new Date(year, month, day, 0, 0);
  const endOfDay = new Date(year, month, day, 23, 59);

  const events = CalendarApp.getDefaultCalendar().getEvents(startOfDay, endOfDay);
  const event = selectStatusEvent(events, now);
  const profile = event ? buildProfile(event) : { status_text: "", status_emoji: "" };

  postSlackStatus(profile);
}

function selectStatusEvent(events, now) {
  let firstAllDayEvent = null;

  for (const event of events) {
    const start = event.getStartTime();
    const end = event.getEndTime();
    if (end - start > MAX_EVENT_DURATION_MS) continue;

    if (event.isAllDayEvent()) {
      if (!firstAllDayEvent) firstAllDayEvent = event;
      continue;
    }

    if (start <= now && now <= end &&
        !INACTIVE_GUEST_STATUSES.includes(String(event.getMyStatus()))) {
      return event;
    }
  }

  return firstAllDayEvent;
}

function buildProfile(event) {
  const title = event.getTitle();
  const start = formatEventTime(event.getStartTime());
  const end = formatEventTime(event.getEndTime());
  const rule = STATUS_EMOJI_RULES.find(([pattern]) => pattern.test(title));

  return {
    status_text: title + "（" + start + "〜" + end + "）",
    status_emoji: rule ? rule[1] : ":spiral_calendar_pad:",
  };
}

function formatEventTime(time) {
  return time.getHours() + ":" + String(time.getMinutes()).padStart(2, "0");
}

function postSlackStatus(profile) {
  const token = PropertiesService.getScriptProperties().getProperty("SLACK_BOT_TOKEN");
  if (!token) {
    Logger.log("Set SLACK_BOT_TOKEN in Script Properties before running main.");
    return;
  }

  return UrlFetchApp.fetch("https://slack.com/api/users.profile.set", {
    method: "post",
    contentType: "application/json; charset=utf-8",
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify({ profile }),
  });
}
