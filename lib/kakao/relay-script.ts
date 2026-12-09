// 메신저봇R(안드로이드) 릴레이 스크립트 생성. 관리자 화면에서 주소·비밀값을 채워 복사할 수 있게 합니다.
export function buildRelayScript(opts: { url: string; secret: string; rooms: string[] }): string {
  const rooms = JSON.stringify(opts.rooms)
  return `/**
 * 프레시팜 카톡 주문 릴레이 (메신저봇R)
 * 오픈채팅방에 새 메시지가 오면(알림) 그 내용을 프레시팜 사이트로 보냅니다.
 * - 답장은 하지 않습니다(방에 아무것도 쓰지 않음).
 * - 인터넷이 끊기면 모아 두었다가 다시 보냅니다(최대 500개).
 * - API2(새 방식)와 레거시 방식 모두에서 동작합니다.
 */
var CONFIG = {
  URL: ${JSON.stringify(opts.url)},
  SECRET: ${JSON.stringify(opts.secret)},
  // 받을 방 이름(정확히). 비워 두면 모든 단체/오픈채팅방
  ROOMS: ${rooms},
  ONLY_GROUP: true,
  PING_MINUTES: 10
};

var queue = [];
var sending = false;
var USING_API2 = (typeof BotManager !== "undefined");

function post(body) {
  var res = org.jsoup.Jsoup.connect(CONFIG.URL)
    .header("Content-Type", "application/json; charset=utf-8")
    .header("Authorization", "Bearer " + CONFIG.SECRET)
    .requestBody(JSON.stringify(body))
    .ignoreContentType(true)
    .ignoreHttpErrors(true)
    .timeout(15000)
    .method(org.jsoup.Connection.Method.POST)
    .execute();
  return res.statusCode();
}

function flush() {
  if (sending || queue.length === 0) return;
  sending = true;
  try {
    while (queue.length > 0) {
      var batch = queue.slice(0, 30);
      var code = post({ messages: batch });
      if (code === 200) {
        queue.splice(0, batch.length);
      } else {
        if (code === 401) Log.e("[프레시팜] 비밀값이 맞지 않아요 (401). 관리자 화면에서 스크립트를 다시 복사하세요.");
        else Log.e("[프레시팜] 전송 실패 " + code + ", 나중에 다시 보냅니다");
        break;
      }
    }
  } catch (e) {
    Log.e("[프레시팜] 전송 오류: " + e);
  } finally {
    sending = false;
  }
}

function runLater(fn) {
  new java.lang.Thread(new java.lang.Runnable({ run: fn })).start();
}

function handle(room, sender, text, isGroup, packageName, logId) {
  if (packageName && String(packageName) !== "com.kakao.talk") return;
  if (CONFIG.ONLY_GROUP && !isGroup) return;
  if (CONFIG.ROOMS.length > 0 && CONFIG.ROOMS.indexOf(String(room)) < 0) return;
  queue.push({
    room: String(room),
    sender: String(sender),
    text: String(text),
    timestamp: Date.now(),
    message_id: logId ? String(logId) : null
  });
  if (queue.length > 500) queue.shift();
  runLater(flush);
}

function pingNow() {
  try { post({ ping: true, info: "msgbot " + (USING_API2 ? "api2" : "legacy") + ", 대기 " + queue.length }); } catch (e) {}
  flush();
}

// 연결 확인: 켜질 때 한 번, 그 뒤 PING_MINUTES마다 (관리자 화면 '마지막 연결'에 표시)
var pinger = new java.lang.Thread(new java.lang.Runnable({
  run: function () {
    try {
      while (true) {
        pingNow();
        java.lang.Thread.sleep(CONFIG.PING_MINUTES * 60000);
      }
    } catch (e) { /* 다시 컴파일하면 멈춤 */ }
  }
}));
pinger.setDaemon(true);
pinger.start();

// ── API2 (메신저봇R 0.7.x 이상 기본) ──
if (USING_API2) {
  var bot = BotManager.getCurrentBot();
  bot.addListener(Event.MESSAGE, function (msg) {
    var g = (typeof msg.isGroupChat === "function") ? msg.isGroupChat() : msg.isGroupChat;
    handle(msg.room, msg.author.name, msg.content, g, msg.packageName, msg.logId);
  });
  bot.addListener(Event.START_COMPILE, function () { try { pinger.interrupt(); } catch (e) {} });
}

// ── 레거시 API ──
function response(room, msg, sender, isGroupChat, replier, imageDB, packageName) {
  if (USING_API2) return;
  handle(room, sender, msg, isGroupChat, packageName, null);
}
function onStartCompile() {
  try { pinger.interrupt(); } catch (e) {}
}
`
}
