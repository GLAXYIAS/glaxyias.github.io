/* Ad-network blocker and game hosting for the whole site.
 *
 * Served from the site root so it controls every page (a worker under /JS/ could only control
 * /JS/). Some games rebuild their page in a fresh document and re-create ad <script> tags there,
 * which an in-page blocker cannot always reach; those requests still pass through this worker.
 * Everything that is not an ad is fetched normally and never cached.
 *
 * Game files live in the GLAXYIAS/nullx-games repo and chat files live in the GLAXYIAS/nullx-chat
 * repo. Both are served by GitHub Pages, and this worker pulls them from there. The public
 * /lessons/ and /study-groups/ paths stay on this site, so games and chat keep their saves and sign-in
 * (localStorage belongs to this site) and the close guard / terms gate below still work.
 * The R2 bucket is only a backup copy for files that are not in the games repo.
 * Old /Games/, /g/ and /chat/ links redirect to the new paths.
 */
var AD_HOSTS = [
  'googlesyndication.com', 'googleadservices.com', 'doubleclick.net', 'googletagmanager.com',
  'google-analytics.com', 'googletagservices.com', 'imasdk.googleapis.com', '2mdn.net',
  'adinplay.com', 'adnplay.com', 'script.ac', 'adthrive.com', 'raptive.com', 'marmalade.tv',
  'taboola.com', 'outbrain.com', 'propellerads.com', 'adsterra.com', 'exoclick.com',
  'juicyads.com', 'popads.net', 'popcash.net', 'onclickads.net', 'monetag.com', 'adcash.com',
  'tsyndicate.com', 'hilltopads.net', 'ezoic.net', 'nitropay.com', 'playwire.com',
  'venatusmedia.com', 'gamemonetize.com', 'gamedistribution.com', 'adnxs.com', 'criteo.com',
  'revcontent.com', 'mgid.com', 'scorecardresearch.com', 'quantserve.com', 'hotjar.com',
  'connect.facebook.net', 'btloader.com', 'confiant.com', 'snigelweb.com', 'freestar.com',
  'pubmatic.com', 'rubiconproject.com', 'poki.com', 'poki-sdk', 'game-cdn.poki.com',
  'crazygames.com', 'sdk.crazygames.com', 'gdsdk.com', 'html5.gamedistribution.com'
];
var AD_PATH = /\/(pagead|adsbygoogle|adserver|ads?\.js|adframe|prebid|popunder|banner-ads?)\b/i;

function isAd(url) {
  var u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  var host = u.hostname.toLowerCase();
  for (var i = 0; i < AD_HOSTS.length; i++) {
    var d = AD_HOSTS[i];
    if (host === d || host.slice(-(d.length + 1)) === '.' + d) return true;
  }
  return u.hostname === self.location.hostname && AD_PATH.test(u.pathname);
}

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });


/* ---- Games hosted in the R2 bucket ---------------------------------------
 * The bucket keeps the old Games/<folder>/... keys. Public /lessons/<folder>/ paths map
 * to those keys, so a game's relative asset links keep working without any R2 changes.
 * /g/_sync/ is site code used by the dashboard and settings pages, not a
 * game, so it stays on GitHub Pages.
 *
 * Game HTML is cached for 5 minutes and everything else for an hour. A longer
 * time would be faster, but a game fixed under the same file names would then
 * keep showing the old copy for days.
 */
var GAMES_BUCKET = 'https://pub-73e000427ec547d69dd99e78cd74442e.r2.dev';
var GAMES_FROM_BUCKET = true;
var GAMES_CDN_BASE = 'https://glaxyias.github.io/nullx-games';
var CHAT_CDN_BASE = 'https://glaxyias.github.io/nullx-chat';

/* The site lives at the root of glaxyias.github.io. SITE_BASE stays as the
 * prefix hook: it is empty now, so site paths are the real paths, while the
 * R2 bucket keeps its original keys (Games/<folder>/...). */
var SITE_BASE = '';
var LESSONS_BASE = '/lessons';
var LESSONS_MEDIA = '/lessons/_media';
var LESSONS_RECORDS = '/lessons/_records';
var GROUPS_BASE = '/study-groups';

function sitePath(pathname) {
  if (pathname === SITE_BASE) return '/';
  if (pathname.indexOf(SITE_BASE + '/') === 0) return pathname.slice(SITE_BASE.length);
  return pathname;
}

function isGameUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return false;
    var p = sitePath(u.pathname);
    if (p.indexOf(LESSONS_BASE + '/') !== 0) return false;
    if (p.indexOf(LESSONS_RECORDS + '/') === 0) return false;
    return true;
  } catch (e) {
    return false;
  }
}

function isChatUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return false;
    var p = sitePath(u.pathname);
    if (p !== GROUPS_BASE && p.indexOf(GROUPS_BASE + '/') !== 0) return false;
    /* These two tiny files stay in this repo. Browsers load a push worker
       script directly, so it must exist on this address. They load the real
       worker from the chat repo. */
    if (p === GROUPS_BASE + '/reminder-worker.js' || p === GROUPS_BASE + '/offline-worker.js') return false;
    return true;
  } catch (e) {
    return false;
  }
}

function isLegacyGameUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return false;
    var p = sitePath(u.pathname);
    return p === '/Games' || p === '/g' || p.indexOf('/Games/') === 0 || p.indexOf('/g/') === 0;
  } catch (e) {
    return false;
  }
}

/* ---- Account wall for game pages -----------------------------------------
 * The site's sign-in gate writes a timestamp into this Cache API marker only
 * after Supabase confirms a real session. A worker cannot read localStorage,
 * and browsers hide cookies from its requests, so Cache API is the shared
 * signal. Cache missing means this browser has no gate data (or storage is
 * blocked), and games keep working; an existing cache with no fresh marker
 * means the visitor has not signed in, so the game page is sent to the gate.
 */
var AUTH_CACHE = 'nx-auth-gate-v1';
var AUTH_MARKER = '/__nx_auth_marker__';
var AUTH_MAX_AGE = 2 * 60 * 60 * 1000;

/* Sign-in wall switch. Off for now: game pages open without an account. Turn
   on together with the switch in study-tools/account-gate.js and
   study-tools/site-helper.js. */
var SIGN_IN_ON = false;

function hasFreshAccountMarker() {
  if (!SIGN_IN_ON) return Promise.resolve(true);
  if (typeof caches === 'undefined') return Promise.resolve(true);
  var key = new URL(AUTH_MARKER, self.location.origin).href;
  return caches.has(AUTH_CACHE).then(function (exists) {
    if (!exists) return true;
    return caches.open(AUTH_CACHE).then(function (cache) {
      return cache.match(key);
    }).then(function (hit) {
      if (!hit) return false;
      return hit.text().then(function (value) {
        var written = Number(value);
        if (!isFinite(written) || written <= 0) return false;
        var age = Date.now() - written;
        return age >= 0 && age < AUTH_MAX_AGE;
      });
    });
  }).catch(function () { return true; });
}

function guardGameAccount(request) {
  return hasFreshAccountMarker().then(function (allowed) {
    if (allowed) return guardGamePage(request);
    var url = new URL(request.url);
    var next = url.pathname + url.search;
    var target = new URL(
      '/h/main.html?nxauth=required&next=' + encodeURIComponent(next),
      self.location.origin
    ).href;
    return Response.redirect(target, 302);
  });
}

/* R2 stores objects by exact key and does not turn a directory into index.html,
 * so a game opened as /g/<folder>/ is asked for as Games/<folder>/index.html here.
 */
var LESSON_SUBJECTS = ["algebra", "geometry", "biology", "chemistry", "physics", "history", "geography", "english", "grammar", "literature", "reading", "writing", "vocabulary", "spelling", "fractions", "decimals", "statistics", "calculus", "astronomy", "ecology", "genetics", "civics", "economics", "robotics", "coding", "french", "spanish", "music", "art", "health", "poetry", "debate", "logic", "finance", "ethics", "psychology", "sociology", "geology", "meteorology", "botany", "zoology", "anatomy", "optics", "acoustics", "cartography", "philosophy", "journalism", "drama"];
var LESSON_KINDS = ["lesson", "notes", "practice", "quiz", "worksheet", "review", "guide", "unit", "module", "handout", "activity", "lab", "project", "slides", "reading", "summary", "reference", "examples", "recap", "drill"];
function slugForCode(code) {
  if (!/^[0-9a-f]{12}$/.test(code || '')) return '';
  var n = parseInt(code.slice(0, 8), 16) * 65536 + parseInt(code.slice(8), 16);
  var subj = LESSON_SUBJECTS[n % LESSON_SUBJECTS.length];
  var kind = LESSON_KINDS[Math.floor(n / LESSON_SUBJECTS.length) % LESSON_KINDS.length];
  return subj + '-' + kind + '-' + code.slice(6);
}
/* New lesson folder -> folder name kept in the R2 bucket (the bucket keeps its
   original Games/<folder>/ keys, so nothing is written to the bucket). */
var LESSON_DIRS = {"ethics-guide-de1e82":"bonkers","philosophy-unit-ae087d":"vex3","geometry-activity-0dbe21":"snowball-io","ecology-review-c3f943":"escalating-duel","fractions-worksheet-63e48e":"haroldsbadday","physics-unit-351294":"castlevania-harmony-of-dissonance","geology-activity-62eb85":"summer-rider-3d","botany-lab-3431f7":"btd3","geology-review-ea4555":"silk-melody","acoustics-worksheet-6f54ab":"zuma","acoustics-quiz-735c3b":"silver","geography-slides-09be76":"achievement-unlocked-3","vocabulary-summary-81861c":"banditgunslingers","sociology-recap-6e5604":"sonic1scorerush","botany-project-5d7a27":"stick-with-it","english-reference-f0eac7":"icy-purple-head","meteorology-drill-0b2676":"super-kid-adventure","health-reference-c04c5d":"streetfighter2cearcade","chemistry-slides-de96f3":"serving-up-madness","health-worksheet-93501d":"fuchsiax","robotics-module-c46157":"sushi-unroll","spelling-module-8dfb8d":"super-mario-crossover","algebra-practice-69f260":"basketball-frvr","literature-unit-a49859":"beach-boxing-simulator","vocabulary-lab-4417dc":"electric-man-2","physics-activity-2b66a4":"temple-run-2","meteorology-project-1be626":"bulletforce","finance-guide-cbffc1":"ben-10-protector-of-earth","meteorology-examples-2a5516":"space-wars-battleground","optics-handout-8d9d5a":"glover","french-slides-186049":"speed-stars","botany-activity-7c85c7":"cover-orange-players-pack","drama-practice-a9748f":"gobble","history-slides-3d1cb5":"skinwalker","physics-handout-7303b4":"offline-paradise","robotics-slides-32d787":"hero3flyingrobot","zoology-recap-d167c8":"skibshooter","botany-notes-65e397":"amigo-pancho-2","music-practice-6761fb":"skibidi-in-the-backrooms","acoustics-worksheet-3c55ab":"BSV","geography-lab-c12816":"super-mario-bros-3","fractions-notes-8fc3fe":"swordfight","spelling-lab-3f4a5d":"duck-life-2","music-drill-a5e56b":"gunnight","psychology-quiz-84cef3":"into-space-2","vocabulary-practice-b8546c":"cheese-is-the-reason","philosophy-quiz-ae493d":"subway-surfers-havana","biology-recap-6750e2":"goal-south-africa","chemistry-quiz-b3a293":"bad-ice-cream","journalism-handout-dca0de":"backyardsoccer","robotics-module-cf9997":"george-and-the-printer","coding-notes-9d2a08":"super-mario-63-redux","meteorology-lesson-5f4126":"raftwars2","literature-activity-d4cbe9":"Bitcoin","meteorology-reference-5a9466":"skywire","acoustics-handout-0aea5b":"another-world","drama-practice-b68b0f":"1-on-1-soccer","anatomy-reference-a61ce9":"raftwars","calculus-project-d84551":"bloons-player-pack-2","botany-slides-cdb257":"innkeeper","civics-slides-c2b405":"handshakes","fractions-activity-a20cae":"blocky-snakes","meteorology-review-50f0d6":"sonny-2","zoology-project-3920e8":"battle-simulator","journalism-reference-7dae2e":"solitaire","chemistry-unit-640d13":"ragdoll-playground","coding-reference-11a218":"whack-your-boss","writing-activity-4e716b":"skate-it","genetics-worksheet-eb8a94":"into-space","acoustics-guide-8b4b8b":"santy","economics-handout-bc4f86":"sega2gg","sociology-reading-6c0344":"slide-in-the-woods","algebra-handout-355b30":"time-shooter-2","music-slides-e4bccb":"subway-surfers-monaco","journalism-module-9b98ae":"castlevania-bloodlines","chemistry-summary-4d1113":"impossible-quiz-2","botany-quiz-7e8237":"balls-and-bricks-good","grammar-practice-45a428":"Vex","journalism-examples-1b131e":"angry-birds-slingshot-frenzy","logic-lesson-a19420":"bridge-race","physics-module-a1a5c4":"dr-does-chemistry-quiz","geology-recap-543705":"waterworks","geometry-review-baeab1":"cloverpit","health-lesson-634a9d":"sonic-spinball","chemistry-project-f7fc83":"ADOFAI","civics-practice-63b1b5":"gran-turismo-2","meteorology-review-948296":"chickencs","geology-guide-3b0785":"penalty-kick","genetics-recap-c11f34":"solar-smash","meteorology-recap-183706":"sugar-sugar","spelling-practice-37156d":"subway-surfers-buenosaires","economics-worksheet-887316":"star-fox","grammar-project-dd0e48":"batter-up","geometry-activity-4af2e1":"dokidoki","physics-handout-bfc074":"table-tennis-world-tour","art-activity-a77abc":"sonicinsm64","civics-slides-0f6d05":"yoshisstrangequest","geography-recap-a14626":"side-effects","robotics-handout-d71f47":"dinodudes","history-lab-d15615":"steal-a-brainrot","optics-guide-f8fd0a":"loz1","geometry-worksheet-1dfc81":"icefishing","poetry-module-4e89de":"hardware-tycoon","physics-handout-aafdb4":"badbodyguard","meteorology-lab-3e01b6":"battlezone","geometry-project-ed7a41":"subway-surfers-berlin","physics-review-c82674":"spewer","optics-lab-79027a":"decision","psychology-slides-559d93":"gangster-bros","spanish-guide-a4623a":"into-space-3","geology-drill-7765b5":"jetrush","biology-recap-bf5e22":"smash-karts","reading-drill-79b19a":"cover-orange-players-pack-2","ecology-lesson-810293":"binding-of-isaac-demo","geography-quiz-6e3f16":"sniper-shot","finance-activity-105001":"indian-truck-simulator","journalism-reference-ac226e":"balantro","zoology-lesson-7221a8":"dbzsuperwarriorssonic","history-examples-957775":"bounce-back","journalism-drill-3ff6fe":"sift-heads-cartels-act-2","art-guide-325d3c":"edelweiss","fractions-lab-08825e":"takeover","decimals-activity-95392f":"inkgame","cartography-drill-298efc":"subway-surfers-barcelona","ethics-guide-efd302":"slope-plus","economics-handout-ddf906":"checkers","reading-lab-f0c35a":"volley-random","music-drill-af572b":"big-shot-boxing","music-activity-ead9bb":"agario-lite","psychology-module-613c23":"animalcrossingwildworld","drama-lab-53caff":"bubble-tanks","fractions-recap-c1136e":"sift-heads-cartels-act-3","biology-unit-8a7b92":"carcrash3","spelling-unit-b0c9dd":"ahoysurvival","music-review-d8860b":"blackjack","debate-reference-f7c9df":"amigo-pancho-4","physics-unit-0a1494":"chicken-scream","art-examples-ed928c":"baseballbros","spelling-review-c549fd":"akumanor-gaiden","calculus-reference-b91e51":"super-mario-world","ecology-examples-7dc503":"big-time-butter-baron","geometry-notes-164bb1":"sonic-advance-3","english-lab-b77017":"bmx2","health-examples-a4e74d":"uno","art-review-25200c":"hill-climb-racing-lite","spanish-summary-a1772a":"vex6","civics-handout-814345":"space-is-key","decimals-reading-df696f":"game-and-watch-collection","coding-handout-4fe448":"adarkroom","physics-reference-29a0c4":"abandoned-3","geography-activity-a29366":"mutilateadoll","english-lab-6cc957":"endless-war-4","optics-review-06d31a":"bearbarians","genetics-lab-0c7ea4":"sprinter","reading-reference-6e714a":"red-tie-runner","health-summary-810e6d":"Dogeminer1","drama-lesson-bd6e6f":"jumping-shell","geology-lesson-8bd1e5":"amidst-the-sky","optics-lab-d3673a":"bloodmoney","sociology-summary-154434":"baseball","acoustics-handout-279b5b":"stickman-kingdom-clash","spanish-quiz-9b6c6a":"boxhead-2play-rooms","botany-summary-78e9b7":"blood","biology-project-981642":"cyberbung-racing","geography-guide-e60ce6":"gunsmoke","ethics-module-5be2a2":"subway-surfers-mexico","zoology-review-307098":"rolly-vortex","zoology-notes-4baa58":"supercold","biology-project-df55c2":"defendyournuts2","physics-lab-679bd4":"geometryvibes","grammar-worksheet-9a5c08":"upgrade-complete-2","geography-drill-d4d896":"the-re-up","geometry-drill-6c5051":"mr-mine","ecology-notes-d4cbc3":"class-of-09","philosophy-module-3097ed":"arenaking","art-unit-5caaec":"super-smash-flash-2","meteorology-activity-0e6086":"bloons-player-pack-1","drama-reading-c682cf":"sniper-v2","coding-drill-bc2368":"snowbrosgenesis","spelling-module-08170d":"alien-sky-invasion","drama-summary-3b47bf":"castlevania","ecology-slides-b90b83":"bloons-player-pack-4","ecology-handout-9c9883":"secret-of-mana","algebra-reading-a8db60":"ancientsins","anatomy-recap-a2e3c9":"earthbound","logic-unit-890d30":"boba-simulator","acoustics-worksheet-e11a2b":"castlevania-2","cartography-quiz-e83a3c":"2048","finance-quiz-93d031":"Dogeminer2","english-unit-9ab757":"yumenikki","biology-lab-9d4452":"seven-days","geology-notes-b6d195":"hellron","civics-reading-95ce35":"snail-bob-3","anatomy-guide-29afc9":"storm-the-house-2","psychology-quiz-8a1a73":"leader-strike","music-module-017f5b":"eaglercraft-odd-future","literature-handout-3ead39":"akoopas-revenge","zoology-practice-843fc8":"schoolboy-runaway","sociology-worksheet-386964":"celeste-mario-dx","ethics-unit-8a74f2":"sereni-trove","spelling-project-3b254d":"crunchball-3000","astronomy-guide-b3cd32":"ultimate-mortal-kombat-3","art-slides-a2648c":"sierra-7","ethics-practice-7d65c2":"snail-bob-2","psychology-recap-17b183":"daddish","drama-notes-c9729f":"bubble-tanks-2","meteorology-notes-14ca56":"sonic-advance-2","geology-reading-dd4545":"push-your-luck","coding-recap-2822b8":"stick-rpg","fractions-notes-0251be":"kirby-soft-and-wet","biology-examples-ad71b2":"cut-the-rope","art-slides-02d80c":"running-fred","reading-examples-2f12fa":"backyard-baseball-10","anatomy-slides-151059":"awesome-tanks-2","psychology-reading-880303":"gangsta-bean-2","vocabulary-drill-6d385c":"glory-hunters","algebra-reading-6f1ea0":"earn-to-die","anatomy-examples-580199":"bloons","geography-examples-e65c36":"bcadventure","history-review-7256b5":"sandboxcity","robotics-handout-85d8c7":"ricochetkills2","history-lesson-b16045":"bloxorz","journalism-recap-14d50e":"bad-bodyguards","calculus-drill-7db361":"bitplanes","biology-worksheet-42bb02":"centipede","algebra-practice-f2e120":"enchain","algebra-drill-f9e750":"fnaf4","spanish-practice-b1017a":"boxhead-nightmare","spelling-module-01378d":"contra","philosophy-drill-93e2bd":"digdug","decimals-reading-a18c6f":"tecmo-bowl","psychology-worksheet-972aa3":"bubble-shooter","english-examples-f9eb37":"hauntedschool","drama-reading-6ccf0f":"civiballs","literature-recap-005f29":"slime-laboratory","meteorology-examples-41e0d6":"blazedrifter","art-practice-7252bc":"10-minutes-till-dawn","astronomy-slides-52cf02":"galaga","zoology-handout-4f6b98":"GunMayhem","literature-handout-e6e479":"raze3","french-review-bd8e49":"going-balls","logic-reading-2cc1c0":"1v1-lol","health-practice-57e53d":"drift-boss","decimals-worksheet-aaa54f":"ace-combat-3","sociology-unit-275374":"youvs100skibidi","french-guide-1be039":"apesvshelium","spanish-project-fe98da":"core-ball","civics-activity-88e675":"bad-piggies","french-reading-9c7fb9":"angry-birds","spanish-reading-e39dba":"ASRP","poetry-recap-887bfe":"stealth-master","journalism-summary-bd04be":"armor-mayhem-2","coding-slides-4fb508":"car-eats-car-2-deluxe","ethics-module-8d5a22":"boxing-random","coding-handout-d349c8":"sausage-flip","decimals-slides-2c3cbf":"btd6-scratch","poetry-unit-0bf8ae":"subway-surfers-houston","acoustics-review-3a8fdb":"simcity-64","anatomy-reading-0d85c9":"ballblast","fractions-summary-189c5e":"luckyblockobby","genetics-lesson-1dc294":"learn-to-fly-3","drama-notes-8f6fdf":"subway-surfers-zurich","literature-activity-6cb329":"baby-kaizo-world","debate-module-0c429f":"hanger2","coding-project-ad5c98":"earth-taken-3","debate-worksheet-b09b1f":"codercraft","acoustics-reading-9d864b":"fancy-pants-adventures","health-examples-7f544d":"stick-slasher","philosophy-activity-43138d":"subway-surfers-london","acoustics-reading-407ecb":"backyard-football","chemistry-guide-cd9fe3":"rocket-league","french-guide-a75939":"zombotron","writing-reference-af274b":"bearsus","astronomy-quiz-d622a2":"cannon-balls-3d","botany-drill-80c5f7":"cats-love-cake-2","reading-review-b1027a":"lozminishcap","ecology-handout-19f943":"papas-wingeria","literature-quiz-2a5459":"tag","art-examples-7db40c":"upgradecomplete","fractions-activity-66a22e":"snow-bros","meteorology-drill-4c1236":"sportsheads-icehockey","biology-lab-135e52":"getting-over-it","astronomy-reading-948932":"scarlet-shift","optics-handout-def69a":"rise-higher","reading-summary-70fd9a":"wordle","botany-unit-614bf7":"killover","biology-review-d5b532":"yarsrevenge","grammar-module-79aa08":"getaway-shootout","algebra-activity-345760":"sandtris","genetics-unit-7c90e4":"shadow-courier","debate-handout-4b280f":"sovereignoftheskys","history-recap-d8ab65":"youarelucky","genetics-slides-298944":"bubble-tanks-arenas","drama-review-fa6edf":"drivemad","vocabulary-examples-97b13c":"saihatestation","art-review-b4108c":"subway-surfers-st-petersburg","art-handout-0c910c":"slicemaster","acoustics-reading-2e81cb":"lonewolf","health-examples-cda70d":"archery-world-tour","english-practice-878227":"super-mario-63","optics-summary-61803a":"bob-the-robber-2","fractions-module-6ab38e":"bleach-vs-naruto","vocabulary-guide-b17eac":"vampiresurvivors","acoustics-unit-c6a17b":"grey-box-testing","spanish-module-1de1da":"good-boy-galaxy","robotics-review-0bcd07":"babeltower","genetics-guide-bb95b4":"retrobowl","psychology-drill-c12a33":"geometry-dash-lite","chemistry-notes-8eb633":"shantae","ecology-unit-10b623":"tasty-planet","logic-practice-ff5f80":"binding-of-isaac-wrath-of-the-lamb","vocabulary-quiz-74e09c":"burrito-bison-launcha-libre","drama-worksheet-5595ef":"btd2","botany-lesson-54e8a7":"fragen","astronomy-summary-f3f822":"buck-bumble","anatomy-reading-74ab49":"adventure capitalist","spanish-project-9ab4da":"webfishing","music-recap-4dd8fb":"gun-mayhem-2","geography-reference-3aa6c6":"alien-transporter","geography-lesson-b89686":"effing-machines","spanish-examples-53b4ca":"deadzed","journalism-quiz-1fb0be":"raze2","french-drill-9d4b29":"zombie-derby-2","calculus-unit-b5a9e1":"angry-birds-space","grammar-examples-03c578":"slice-it-all","calculus-worksheet-3c5e11":"swords-and-souls","decimals-review-4d41ff":"throw-a-potato-again","poetry-activity-088fbe":"decision2","civics-quiz-88c765":"subway-surfers-iceland","health-unit-c430ed":"strikeforce-kitty-last-stand","statistics-examples-a9f040":"silk","art-reference-08f1dc":"street-fighter-2","spanish-recap-c0e9fa":"sonicclassics","journalism-reading-56a4ce":"eagle-ride","coding-summary-273068":"crazy-chicken-3d","economics-guide-86e3f6":"bloons-player-pack-5","physics-notes-b816f4":"silhouette-showdown","physics-module-079e04":"riddle-school-5","statistics-recap-136230":"just-one-boss","decimals-examples-609b7f":"super-drome-bugs","geometry-worksheet-5cf681":"sonic-and-knuckles","geology-lab-76c8f5":"ben-10-galactic-racing","philosophy-lab-e34d3d":"timeshooter3","decimals-practice-6b24ef":"backrooms-2d","meteorology-activity-676006":"backrooms","chemistry-activity-141023":"factoryballs3","finance-handout-4b6e11":"elasticface","statistics-module-81ab50":"arsonate","geology-project-6328e5":"celeste","biology-handout-521f72":"crazy-climber","fractions-notes-f5a4fe":"tank-pixel","acoustics-guide-a7530b":"aceattorernefgsdg","reading-review-39147a":"eaglercraft-nebula","geography-activity-4610e6":"shopping-cart-hero","geology-recap-7e2145":"riddle-school","botany-notes-cdb757":"bigneontowertinysquare","optics-lesson-e6292a":"blobs-story-2","botany-reference-2c32e7":"hipster-kickball","zoology-module-7989a8":"fnaf","music-worksheet-d7ee5b":"skywire-2","decimals-worksheet-241b0f":"agar","spanish-slides-a7bc0a":"endless-war-5","spanish-module-15909a":"basketbros","geometry-recap-ce97a1":"cavestory","ecology-examples-484f03":"strike-force-heroes","economics-drill-f24e26":"bloons-2","french-slides-0b99c9":"chibi-knight","music-summary-d860ab":"awesome-pirates","poetry-handout-31a14e":"snail-bob-4","biology-summary-7e90d2":"the-last-stand","algebra-slides-48ceb0":"earthbound-3","literature-review-a0dfb9":"pac-man","writing-unit-7e609b":"serious-sam-advance","philosophy-quiz-6d71bd":"sonic-1-mobile","english-review-bbd9b7":"akoopas-revenge-2","writing-reading-2e36ab":"castlevania-3","health-drill-76242d":"insomniary","finance-module-6ba7e1":"learn-to-fly-idle","music-handout-59aa8b":"achievement-unlocked","robotics-handout-097107":"ballistic","zoology-reference-ec9e68":"effing-zombies","robotics-reading-d1f8b7":"bubble-shooter-pirate","vocabulary-quiz-62539c":"super-house-of-dead-ninjas","chemistry-slides-3626b3":"blackjack-battle","vocabulary-notes-f252fc":"cs-1-6","philosophy-recap-b94d4d":"intrusion","journalism-reading-a5880e":"sonichellfiresaga","psychology-notes-3b79d3":"9007199254740992","philosophy-activity-fb9fcd":"aquaparkio","grammar-slides-a14d78":"apple-worm","philosophy-notes-8f4a5d":"duck-life","botany-reference-e46d67":"backyard-baseball-09","calculus-worksheet-05d3d1":"elytraflight","art-handout-30d74c":"bitburner","anatomy-guide-7909c9":"dadnme","geography-review-110db6":"clear-vision-5","calculus-guide-22b5b1":"rooftop-snipers","spanish-reference-c7a21a":"burgertime","fractions-review-eed67e":"crazy-crash-landing","botany-handout-8a5c97":"tiny-fishing","grammar-review-9130f8":"adventneon","meteorology-worksheet-578ce6":"angry-birds-showdown","astronomy-reading-eb3632":"roadoffury","botany-project-bed1e7":"deadzed2","spanish-activity-d291ba":"steep-descent","economics-recap-1329b6":"brawl-simulator-3d","spelling-summary-382a1d":"shift3","psychology-lesson-13b0e3":"car-crash-3","biology-reference-60b882":"super-chibi-knight","statistics-recap-131270":"crossy-road","philosophy-guide-2796cd":"orbit-kick","genetics-examples-b433c4":"digtochina","english-handout-08dd37":"assessment-examination","anatomy-practice-4ad909":"zelda2thelegendoflink","zoology-drill-1dd9f8":"the-impossible-game","decimals-examples-3c4d7f":"gorescript-classic","spanish-notes-ade4ca":"gangsta-bean","health-drill-61beed":"sonic-the-hedgehog","statistics-summary-8ad5a0":"space-is-key-2","philosophy-slides-12f01d":"shred-sauce","genetics-lesson-c12a14":"clash-n-slash","drama-examples-73ec5f":"earthworm-jim-2","ecology-recap-b69ff3":"awesome-planes","robotics-unit-b5c567":"bottle-cracks","physics-notes-6ba374":"riddle-school-3","robotics-summary-5cc9e7":"cookie clicker","spelling-activity-911ced":"santa-run","logic-activity-b19c00":"scary-teacher-3d","history-notes-91de35":"little-alchemy-2","psychology-practice-6cad83":"shift","debate-activity-31603f":"shinobi","health-unit-83256d":"blastronaut","ecology-module-d42053":"shift-2","fractions-review-ef3bfe":"fnaf2","statistics-lesson-174410":"17-and-0","cartography-review-b28a1c":"the-pit","robotics-worksheet-7f1217":"capybara-clicker","french-summary-cf3a29":"banjo-tooie","philosophy-handout-08d25d":"skibidi-shooter","poetry-notes-96a10e":"bomberman","logic-worksheet-1184e0":"btts2","optics-notes-da501a":"MotoX3m","optics-project-effaea":"ballz","genetics-project-9a8354":"superhot","logic-project-337920":"bloons-player-pack-3","biology-reading-d0a162":"super-mario-bros","ecology-drill-b66f23":"reach-the-core","civics-unit-aca1e5":"deepest-sword","art-recap-e7813c":"snail-bob","vocabulary-quiz-49415c":"castlevania-circle-of-the-moon","geography-drill-990556":"factoryballs2","psychology-reference-75c5a3":"ragdoll-drop","english-guide-bf05e7":"sonic-3-and-knuckles","civics-quiz-c9a125":"castlevania-aria-of-sorrow","ethics-quiz-ad0cf2":"ghost-trick","debate-drill-9a562f":"shell-survivor","chemistry-activity-4cc5e3":"basketrandom","literature-reference-189f49":"link-to-the-past","meteorology-unit-1eb8f6":"fallout","journalism-practice-98db4e":"bubble-tanks-tower-defense","biology-lesson-7ce702":"hole-io","economics-unit-a0ce66":"stickman-fighter","debate-lesson-339f5f":"b3313-unabandoned-a2","french-lesson-a59559":"sm64land","robotics-worksheet-e83e97":"amigopancho6","astronomy-notes-567bc2":"fashion-battle","genetics-examples-4b6584":"gunblood","history-lesson-844345":"undead-corridor","reading-slides-a8e9ba":"stacktris","fractions-guide-65882e":"riddleschool","ethics-lab-830d32":"bakonmaydie","music-module-d6935b":"cover-orange-journey-space","meteorology-drill-253ef6":"sas-zombie-assault-2","art-activity-e10c7c":"waluigitacostand","history-module-01c585":"excitebike64","statistics-practice-e6a430":"streets-of-rage","acoustics-drill-b9693b":"papas-freezeria","geometry-recap-4c6ee1":"soccerbros","anatomy-reference-98c729":"lasthorizon","art-slides-7473cc":"asmallworldcup","geometry-unit-415e51":"retro-bowl","logic-lab-eeb2b0":"infinite-craft","sociology-practice-8c9144":"jumbo-mario","geometry-project-9645c1":"effing-worms","algebra-slides-4e5470":"stealth-assassin","zoology-activity-da25c8":"earthworm-jim","spanish-reference-cd38da":"hextris","decimals-worksheet-4dfd8f":"ben-10-alien-force","debate-lesson-653e9f":"super-liquid-soccer","vocabulary-lesson-19cb4c":"learn-to-fly","economics-activity-313db6":"clu-clu-land","zoology-unit-90bcf8":"supreme-duelist-2019","biology-quiz-eb11d2":"super-metroid","fractions-practice-981aae":"shift-at-midnight","geography-review-7510b6":"bomberman-2","geography-lesson-66b0c6":"edys-car-simulator","spelling-recap-8f646d":"sea-mongrel","english-quiz-d9ee57":"swords-and-sandals-2","geology-quiz-224e75":"cartoon-network-table-tennis-ultimate-tournament","history-quiz-03d295":"chess","debate-reference-3f809f":"arceuslegend","spanish-module-4f245a":"shotout-4","history-lesson-0f8bc5":"bottlejump3d","anatomy-module-b612a9":"space-company","fractions-notes-4d1fbe":"state-io","poetry-reference-d895de":"idle-dice","zoology-review-92e658":"cactus-mccoy-2","fractions-module-93744e":"helix-jump","sociology-handout-59b0d4":"saul-goodman-run","physics-quiz-a78314":"hei$t","grammar-activity-a06228":"apple-shooter","fractions-recap-b64cae":"konkr-io","statistics-activity-33e170":"cactus-mccoy","geology-reading-19bd45":"vex5","literature-quiz-4df459":"acecombat3","algebra-examples-bd0230":"etrianoddyssey","geography-recap-5e1826":"sonic-revert","chemistry-notes-bcf033":"gimme-the-airpod","psychology-quiz-ef31f3":"super-onion-boy-2","geography-practice-e5a666":"blockpost","sociology-slides-dc9094":"age-of-war","meteorology-examples-b94856":"pou","fractions-summary-c8315e":"jailbreakobby","geology-activity-fe4705":"strike-force-heroes-2","decimals-project-d13c4f":"crazy-cars","botany-slides-af5757":"rooftop-snipers-2","music-recap-7429bb":"bananasimulator","civics-module-7c1fd5":"fluidism","algebra-slides-d4d730":"halflife","geometry-module-dba3c1":"stickman-battle","drama-examples-f8fd9f":"airline-tycoon-idle","music-examples-80ae4b":"baldis-fun-new-school-ultimate","chemistry-quiz-61ba93":"ragdrop","calculus-reading-621771":"haunt-the-house","spelling-notes-02b27d":"ragdoll-archers","ecology-practice-b85873":"creeper-world-2","ethics-handout-a10d12":"papas-pancakeria","spanish-drill-15d96a":"ultrakill","zoology-module-9e42a8":"chess-classic","geometry-quiz-303091":"just-hit-the-button","robotics-lab-c748e7":"diamondhollow","coding-drill-48a3a8":"leafblower","english-project-84ae47":"fancypantsadventure2","philosophy-notes-74fb9d":"riddle-school-2","economics-project-7ff596":"strike-force-heroes-3","spanish-examples-4b358a":"subway-surfers-miami","economics-lesson-8cf0d6":"theclassroom","debate-reading-3f927f":"volleyballchallenge","calculus-practice-745771":"apotris","ethics-guide-91d7c2":"slope-3","spelling-examples-1640fd":"tombofthemask","philosophy-project-4547ad":"snowroad","spelling-guide-d23cad":"evil-glitch","economics-review-df1186":"clear-vision-3","robotics-drill-c9f8a7":"riddle-transfer","chemistry-lab-a82a53":"skibidi-toilet-io","spelling-slides-847bfd":"bob-the-robber","health-handout-f8484d":"tetris-attack","vocabulary-quiz-c2099c":"dieinthedungeon","philosophy-module-8fceed":"loderunner","fractions-quiz-105b5e":"sort-the-court","decimals-reference-fc31cf":"hollow-knight","optics-lesson-ab036a":"helpnobrakes","zoology-slides-d9df18":"acecombat2","art-review-1eeb0c":"bergentruck-201x","psychology-lesson-47cee3":"bushido-blade","optics-project-ae37ea":"shrek-2","philosophy-reference-a2bfed":"amigopancho7","ethics-project-2f6662":"chickenwar","biology-notes-f5dcf2":"we-become-what-we-behold","history-examples-63ed35":"factory-balls","logic-recap-f63e40":"granny","meteorology-slides-73e456":"bloodvox","coding-review-4d09c8":"goldeneye-007","drama-reading-c8538f":"solar-sandbox","economics-project-574316":"chrono-trigger","drama-module-b19aef":"redball3","algebra-reference-e1fb80":"papas-pizzeria","genetics-summary-726224":"getyoked","meteorology-project-5352a6":"sandboxels","art-activity-5aa23c":"station-meltdown","coding-unit-7b2ce8":"super-mario-bros-2","logic-project-7b68a0":"deepersleep","chemistry-guide-7cbf23":"golddiggerfrvr","finance-reference-c12361":"TAPA","astronomy-lesson-fdc392":"lozoracleofseasons","finance-review-07c551":"sonic-2-mobile","french-unit-5d2369":"vex4","meteorology-worksheet-c109e6":"banjo-kazooie","acoustics-reference-3d11eb":"segasonicthehedgehog","chemistry-reading-9588a3":"run-3","coding-lesson-7008d8":"slope-2-player","logic-handout-fffe50":"bubsy","art-examples-b8230c":"fancypantsadventure","zoology-review-e83b18":"inclement-emerald","zoology-handout-488818":"space-is-key-xmas","statistics-recap-fec5f0":"bad-parenting","writing-worksheet-e1bccb":"ultimateassassin2","debate-worksheet-b34f5f":"run","geometry-project-486a01":"zombieroad","meteorology-lab-881ef6":"storm-the-house","cartography-practice-ab368c":"deltarune","sociology-examples-c0c5d4":"duck-life-4","french-examples-ee4ac9":"stick-war-2","geography-activity-e1c126":"survival-race-v2","reading-slides-6adbfa":"glfighters","ethics-summary-a613f2":"amigo-pancho","coding-drill-d835a8":"kim-jong-un-tile-puzzle","civics-reading-b70df5":"recoil","genetics-recap-671eb4":"slowroads","psychology-project-81cce3":"strikeforce-kitty","algebra-reference-f16d80":"btd1","literature-examples-8ec879":"space-invaders","calculus-quiz-89df61":"scale-the-depths","psychology-activity-1f9903":"super-fighters","civics-activity-5b25b5":"cleanup-io","geography-lesson-362206":"interactive-buddy","calculus-notes-b14441":"short-life","history-reference-b6a345":"alien-hominid","ethics-summary-15ccf2":"sky-race-3d","journalism-examples-17675e":"rebuild2","geography-practice-2072e6":"burrito-bison","spelling-handout-b5dc3d":"baldis-basics","reading-handout-25057a":"ahoy-survival","robotics-reading-873677":"the-flip-side","astronomy-module-a50b92":"striker-dummies","psychology-lab-d445f3":"feedingablackhole","physics-summary-c44494":"eggy","cartography-practice-88644c":"snow-rider-3d","anatomy-recap-4cb209":"clear-vision-2","cartography-drill-986c3c":"sentry-fortress","ethics-lesson-eafce2":"simpsons-arcade","economics-unit-ee9166":"side-pocket","astronomy-reference-7d2d52":"bouncybasketball","logic-handout-751490":"happy-wheels","writing-quiz-b240db":"chipschallenge","writing-reading-adf6ab":"stickman-gta-city","french-reading-65a679":"cookieclicker","spelling-review-b13ffd":"super-dark-deception","optics-quiz-fed87a":"ben10-ultimate-alien","economics-quiz-5ac9a6":"bank-robbery-2","robotics-project-ab4c57":"et-the-extra-terrestrial","spanish-unit-1b26ea":"clear-vision-4","health-activity-9207bd":"wariowareinc","geometry-summary-ca4851":"crazy-cattle-3d","cartography-examples-a5fe9c":"scribblenauts","music-handout-29a48b":"crash-bandicoot","zoology-worksheet-8f2d28":"hanger","geology-module-5625a5":"slot-or-not","physics-unit-794854":"sands-of-the-coliseum","coding-project-cf7698":"stone-grass-mowing-simulator","art-guide-dadafc":"subway-surfers-new-orleans","cartography-notes-1ca2dc":"black-knight","robotics-worksheet-ee4497":"earth-taken","spelling-lab-81f7dd":"redball","drama-recap-4e9fcf":"tetris","astronomy-review-ad93c2":"wheely","journalism-worksheet-604dee":"Escaperoad","philosophy-unit-70493d":"raze","coding-recap-2fabb8":"sonic-advance","biology-notes-02f272":"jetski-race","logic-lesson-2b3760":"papas-taco-mia","grammar-reading-a132e8":"space-waves","health-lab-21162d":"slope","algebra-quiz-46c690":"kill-the-ice-age-baby-adventure","fractions-module-59c44e":"vex7","geology-practice-855145":"enduro","journalism-quiz-6cc8be":"dayintheoffice","anatomy-reference-2f5269":"subway-surfers-winter-holiday","music-guide-b9cabb":"streetfighter1arcade","history-unit-ca6a55":"chaos-faction-2","drama-reference-49d7ef":"sonicinsmw","civics-notes-199c85":"doodle-jump","botany-summary-bbb537":"stackball","calculus-practice-f5a271":"hobo-4","cartography-worksheet-e784ac":"sonic-exe-original","algebra-reference-66e8c0":"slenderman-the-8-pages","history-quiz-eeca95":"special-mission","history-unit-3c1615":"scary-shawarma","biology-worksheet-1c3b02":"station-141","fractions-project-0db30e":"captain-lang","spelling-examples-433c3d":"cover-orange-journey-pirates","optics-practice-054a0a":"evolution","algebra-quiz-d571d0":"cover-orange-players-pack-3","statistics-reading-b1d3f0":"the-impossible-quiz","logic-handout-f55e50":"rebuild","algebra-drill-716310":"bubble-tanks-3","poetry-drill-f2e5ee":"cod4","spelling-handout-7167fd":"cheese-chompers-3d","poetry-project-0eb05e":"crazy-penguin-catapult","english-handout-7d2037":"super-smash-bros","optics-recap-8d9e0a":"vex2","psychology-worksheet-f170e3":"fireblob","music-examples-3f020b":"amigo-pancho-3","art-activity-5f70bc":"IMT","logic-notes-d57e90":"cellar-door","history-drill-83cb15":"learn-to-fly-2","history-notes-75fff5":"idlefootballmanager","botany-activity-b90347":"super-star-car","coding-recap-846478":"badmondaysimulator","finance-lab-147371":"star-fox-64","chemistry-quiz-956253":"space-bar-clicker","health-module-84335d":"ace-gangster-taxi","botany-handout-428097":"super-mario-kart","debate-practice-d8e0ff":"baldis-basics-remastered","art-guide-356afc":"DeadSignal","robotics-drill-0062a7":"lemmings","cartography-slides-48e89c":"subway-surfers-beijing","decimals-drill-cd125f":"sonic2scorerush","drama-lab-5c853f":"karlson","spelling-summary-b3ac9d":"circloo-2","geography-worksheet-d1c806":"egg","geometry-project-363e01":"basketballstars","geometry-activity-5a4421":"streetfighter2arcade","genetics-reading-8717b4":"clear-vision","acoustics-drill-43cc3b":"wheely-2","ecology-practice-a0b6b3":"sushi-cat","logic-summary-f190b0":"vvvvvv","philosophy-lab-9cfebd":"stick-merge","journalism-reading-924b8e":"gunspin","robotics-activity-651eb7":"epic-battle-fantasy-5","spelling-guide-205f2d":"temple-of-boom","french-project-2de499":"vex","decimals-reading-33b52f":"bio-evil-4","economics-examples-2f4f06":"zombieexploder","chemistry-project-11f243":"clash-of-vikings","health-practice-7b9e7d":"effing-hail","geology-handout-b12f95":"bow-masters","drama-lesson-0a9daf":"cover-orange-2","music-notes-8f560b":"stickman-hook","fractions-summary-a9b89e":"adatewithdeath","logic-summary-de2430":"bad-ice-cream-2","physics-slides-e84934":"DBS","fractions-handout-d8617e":"bad-time-simulator","spelling-module-3289cd":"spelunky-classic-hd","civics-examples-2d1f85":"basket-battle","history-notes-df8bf5":"stickmerge","economics-module-28edd6":"avalanche","spelling-guide-38466d":"polytrack","zoology-reading-35e448":"btd5","anatomy-practice-1c58c9":"unicycle-hero","algebra-lesson-16c600":"defendyournuts","genetics-guide-692634":"alienhominidgba","biology-lesson-8fd782":"shape-transform","civics-recap-11e575":"deadestate","coding-handout-be6708":"papas-burgeria","coding-practice-92bef8":"storm-the-house-3","ecology-worksheet-dc8253":"advance-wars-2","meteorology-module-8931e6":"curve-ball","astronomy-summary-f96c62":"crazy-plane-landing","drama-summary-aede7f":"beamrider","cartography-activity-27fb0c":"vaportrails","psychology-quiz-578233":"sonic-and-the-falling-star","spelling-module-5bb0cd":"balatro","philosophy-examples-19115d":"ninjaobby","reading-guide-4a78aa":"house-of-hazards","psychology-activity-3b8d43":"abandoned","biology-examples-687b72":"scuba-bear","calculus-quiz-9e8061":"burrito-bison-revenge","anatomy-recap-b21309":"trafficjam3d","psychology-notes-843a53":"table-tanks","poetry-reference-bb9c9e":"zrist","genetics-slides-846c84":"shc1","algebra-project-089940":"bomberman-hero","biology-slides-4fc972":"amigo-pancho-5","geology-examples-775515":"cover-orange-journey-knights","robotics-unit-4cc967":"a-dance-of-fire-and-ice","logic-project-c7fee0":"six-ways-to-die","spelling-recap-0e13ad":"final-earth-2","coding-handout-399708":"vanguard","meteorology-examples-ce9816":"cover-orange","logic-summary-68acb0":"kitten-cannon","music-activity-09bb3b":"TAPA2","literature-slides-feb179":"strikeforce-kitty-2","french-quiz-59cee9":"awesome-tanks","philosophy-notes-f3c39d":"car-destruction-king","health-notes-7c36cd":"telephone-trouble","robotics-drill-24ff67":"car-drawing","french-lesson-56b4d9":"get-on-top","coding-project-f38b18":"run2","cartography-review-5e4ddc":"warioland4","reading-examples-c6683a":"boxing-live-2","ecology-handout-21e703":"earth-taken-2","economics-reference-6b8a16":"slither-io","robotics-module-7c9f57":"cell-machine","acoustics-recap-5c0f4b":"barry-has-a-secret","acoustics-drill-91b3bb":"strikeforce-kitty-league","biology-notes-7608f2":"airline","sociology-reference-7c7d24":"btd4","grammar-summary-220698":"flappy-bird","spanish-worksheet-21c31a":"crystal-castles","economics-examples-0be346":"riddle-transfer-2","robotics-project-8ca897":"rolling-sky","chemistry-project-000243":"commander-keen-4","sociology-quiz-ccc634":"zombopaclypse2","music-lab-3ddc2b":"golden-sun","psychology-activity-518b43":"eaglercraft-wasm","debate-quiz-496d2f":"strikeforcekitty","ethics-review-b2dcd2":"advance-wars","anatomy-drill-88b6f9":"amongus","optics-slides-2c475a":"soccer-random","acoustics-summary-7d953b":"ages-of-conflict","journalism-module-b66fae":"big-flappy-tower-tiny-square","english-guide-88cbe7":"golfbattle","physics-slides-c926f4":"redball2","biology-lab-61e9d2":"stackball-io","reading-recap-8cdbaa":"sydney-shark","economics-lesson-3cfd16":"iron-snout","physics-review-85d134":"gunknight","zoology-unit-dffcf8":"soda-simulator","journalism-worksheet-9bd9ee":"obbyforbrainrot","genetics-summary-9651e4":"sonic-cd","optics-summary-022aba":"wariowarediy","art-handout-5c724c":"leverwarriors","english-reading-5418a7":"arewethereyet","chemistry-slides-76b673":"fisquarium","journalism-unit-1ca4be":"IME","biology-recap-64c7e2":"swords-and-sandals","coding-reading-b11b38":"bigicetowertinysquare","botany-drill-7546f7":"clubby-the-seal","journalism-reading-56408e":"defendyourcastle","decimals-quiz-3500df":"blacksmith-lab","coding-slides-94a148":"bitlife","philosophy-handout-5cc3dd":"AOC","civics-activity-61c9b5":"satryn","astronomy-recap-cd36f2":"dukenukem3d","drama-slides-c9831f":"blightborne","decimals-reference-8cd30f":"block-the-pig","anatomy-guide-5d1049":"alien-hominid-gba","journalism-examples-c9ab5e":"subway-surfers-san-francisco","grammar-slides-fc75f8":"n-gon","acoustics-unit-4ee9fb":"skate-or-die","meteorology-review-e81e16":"skong","history-guide-3868e5":"basketball-legends-2020","vocabulary-reference-59494c":"self","ecology-reading-cdfd33":"kanyezone","decimals-reading-7762af":"car-king-arena","calculus-module-2bd351":"qwop","civics-lab-7e38e5":"lego-batman","calculus-reading-84d531":"age-of-war-2","botany-drill-41b477":"trucksim","statistics-project-a21d10":"streets-of-rage-2","psychology-module-ed8d23":"castle-wars-modern","geography-notes-7918f6":"skyriders","geometry-reading-ca0561":"happyroom","genetics-examples-da3204":"asteroids","music-project-09a75b":"switchblade","art-summary-cd6a2c":"general-chaos","geography-guide-799ce6":"streetfighter2hfarcade","ethics-handout-b9db52":"T^3sahurobby","astronomy-unit-27f862":"dontescape","poetry-worksheet-6ec89e":"earn-to-die-2","writing-reference-7ecf8b":"kirbys-dream-land-3","history-lab-9af215":"tungbaldibasics","geography-project-6c66c6":"iq-ball","sociology-lab-03d034":"snow-rider","poetry-notes-e7ba4e":"stick-war","decimals-review-7a8bff":"basketball-legends","calculus-worksheet-ebbd91":"underneath","geometry-lesson-17a481":"codename-gordon","acoustics-drill-7c453b":"super-smash-flash","vocabulary-slides-3e79bc":"factoryballs4","logic-drill-eaaa70":"fnaf3","english-quiz-c5a497":"bouncemasters","debate-worksheet-fb6edf":"level-devil","physics-notes-70b4b4":"a-date-with-death","art-reference-7ecc5c":"streets-of-rage-3","english-worksheet-561bc7":"brotatoAPNG","astronomy-summary-9bd762":"super-hot","music-recap-189ebb":"achievement-unlocked-2","spanish-unit-0b1b6a":"ace-combat-2","acoustics-summary-b2f73b":"bounty-of-one","civics-lab-a24125":"steak-and-jake","geometry-handout-52a971":"cluster-rush","fractions-lesson-286dce":"shred-mill","vocabulary-unit-04985c":"idle-breakout","zoology-quiz-c40678":"clickerobby","biology-review-14dd72":"cover-orange-journey-gangsters","ecology-recap-304ef3":"yohoho","botany-practice-365147":"bad-ice-cream-3","philosophy-guide-8169cd":"castaway","robotics-activity-912537":"harvest-io","robotics-summary-f40227":"chuzzle","acoustics-worksheet-fefc6b":"sonic-battle","ethics-summary-eb90f2":"line-rider","statistics-activity-e7b230":"sonic-the-hedgehog-2","botany-handout-98f217":"1","astronomy-lab-a051a2":"warfare1944","philosophy-practice-e6f28d":"achilles-2","health-drill-30f7ed":"block-blast","philosophy-lab-81d2bd":"scrapyard-dog"};
function bucketSourcePath(pathname) {
  if (pathname === LESSONS_BASE) return '/Games';
  if (pathname.indexOf(LESSONS_BASE + '/') === 0) {
    var rest = pathname.slice(LESSONS_BASE.length + 1);
    var cut = rest.indexOf('/');
    var folder = cut === -1 ? rest : rest.slice(0, cut);
    var tail = cut === -1 ? '' : rest.slice(cut);
    if (folder === '_media') return '/Games/_dl' + tail;
    if (folder === 'book-covers') return '/Games/_covers' + tail.replace(/^\/photos(?=\/|$)/, '/actual');
    if (Object.prototype.hasOwnProperty.call(LESSON_DIRS, folder)) {
      return '/Games/' + LESSON_DIRS[folder] + tail;
    }
    return '/Games/' + rest;
  }
  return pathname;
}

function bucketPath(pathname) {
  var key = bucketSourcePath(pathname);
  if (key.charAt(key.length - 1) === '/') return key + 'index.html';
  return key;
}

function looksLikeFile(pathname) {
  return /\.[a-z0-9]{1,8}$/i.test(pathname);
}

function withSiteCache(response) {
  if (!response.ok || response.status === 206 || response.status === 304) return response;
  var headers = new Headers(response.headers);
  var type = headers.get('content-type') || '';
  headers.set('Cache-Control', /text\/html/i.test(type) ? 'public, max-age=300' : 'public, max-age=3600');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers
  });
}

function bucketFetch(request, overridePathname) {
  var u = new URL(request.url);
  var site = overridePathname || sitePath(u.pathname);
  var headers = new Headers();
  var range = request.headers.get('range');
  if (range) headers.set('Range', range);
  var ifRange = request.headers.get('if-range');
  if (ifRange) headers.set('If-Range', ifRange);
  var etag = request.headers.get('if-none-match');
  if (etag) headers.set('If-None-Match', etag);

  /* r2.dev answers a burst of requests with 403 instead of the file. A game
   * opens dozens of assets at once, so a single try loses some of them; try
   * again a couple of times before telling the page the file is gone. */
  function ask(path) {
    var tries = 0;
    function once() {
      return fetch(GAMES_BUCKET + path + u.search, {
        method: request.method,
        headers: headers,
        mode: 'cors',
        credentials: 'omit',
        redirect: 'follow'
      }).then(function (response) {
        if (response.ok || response.status === 304 || response.status === 404 || tries >= 2) return response;
        tries += 1;
        return new Promise(function (resolve) { setTimeout(resolve, 150 * tries); }).then(once);
      });
    }
    return once();
  }

  var wanted = bucketPath(site);
  return ask(wanted).then(function (response) {
    /* A folder link without the trailing slash: redirect the way GitHub
     * Pages does, so the game's relative asset links resolve correctly. */
    if (response.status === 404 && wanted === bucketSourcePath(site) && !looksLikeFile(site)) {
      return Response.redirect(u.origin + SITE_BASE + site + '/' + u.search, 301);
    }
    return response;
  }).then(function (response) {
    /* A redirect must reach the browser untouched, not be treated as a miss. */
    if (response.status >= 300 && response.status < 400) return response;
    /* A missing or broken bucket object falls back to the GitHub Pages copy. */
    if (!response.ok && response.status !== 304) return localOrCdn(request);
    return withSiteCache(response);
  }).catch(function () {
    return localOrCdn(request);
  });
}

/* Some mirrored files were never copied into R2 or this repository (Ruffle and
 * several Unity builds are examples). Their /g/_dl/ (or old /Games/_dl/) path
 * still starts with the original CDN host, so that host is the last place to try
 * before giving up. This also keeps working files off R2, which is cheaper.
 */
function mirrorCdnFallback(request) {
  var u = new URL(request.url);
  var m = /^\/lessons\/_media\/(.+)$/.exec(sitePath(u.pathname));
  if (!m) return null;
  var rest = m[1];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(rest)) return null;
  var headers = new Headers();
  var range = request.headers.get('range');
  if (range) headers.set('Range', range);
  var ifRange = request.headers.get('if-range');
  if (ifRange) headers.set('If-Range', ifRange);
  var method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  return fetch('https://' + rest + u.search, {
    method: method,
    headers: headers,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow'
  }).then(function (response) {
    return response.ok ? response : null;
  }).catch(function () {
    return null;
  });
}

function localOrCdn(request) {
  return fetch(request).then(function (local) {
    if (local.ok || local.status === 304) return local;
    var cdn = mirrorCdnFallback(request);
    return cdn ? cdn.then(function (response) { return response || local; }) : local;
  });
}

/* Every game page now lives in this repository, so a page is answered by
 * GitHub Pages and the bucket is only the backup copy. The shared asset
 * mirror under /g/_dl/ (and old /Games/_dl/) is far too big for the site, so
 * those files still come from the bucket first and fall back to the repository copy.
 */
function isBucketAsset(pathname) {
  var p = sitePath(pathname);
  return p === LESSONS_MEDIA || p.indexOf(LESSONS_MEDIA + '/') === 0;
}

function localFirst(request) {
  /* Game pages are 32 KB and change with every deploy. A navigation asks the
   * network for the current page instead of replaying a ten-minute-old copy,
   * so a fix shows up on the first reload; other files keep their cache. */
  var options;
  if (request.mode === 'navigate') options = { cache: 'no-store' };
  return fetch(request, options).then(function (response) {
    if (response.ok || response.status === 304) return response;
    if (response.status >= 300 && response.status < 400) return response;
    /* A missing file or a temporary GitHub Pages error still comes from the bucket. */
    return bucketFetch(request);
  });
}

/* Pull a file from a GitHub Pages repo (a CDN address) for a site path.
 * The browser keeps its site address, so site sign-in, saves and scripts work. */
function siteCdnFetch(request, base) {
  var u = new URL(request.url);
  var site = sitePath(u.pathname);
  var headers = new Headers();
  /* Send Range (a safe header) so audio and video can seek. Do not send
     If-Range or If-None-Match: they are not safe headers, so the browser
     would first send an OPTIONS preflight, GitHub Pages answers 405, and the
     fetch would fail and drop back to the R2 bucket. */
  var range = request.headers.get('range');
  if (range) headers.set('Range', range);
  var method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  return fetch(base + site + u.search, {
    method: method,
    headers: headers,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow'
  }).then(function (response) {
    /* GitHub Pages redirects a folder link to add the slash. Keep that slash
       on our own address too, so the page's relative links stay correct. */
    if (response.ok && !looksLikeFile(site) && site.charAt(site.length - 1) !== '/') {
      var finalPath = '';
      try { finalPath = new URL(response.url).pathname; } catch (e) {}
      if (finalPath.charAt(finalPath.length - 1) === '/') {
        return Response.redirect(u.origin + SITE_BASE + site + '/' + u.search, 301);
      }
    }
    return response;
  });
}

function gamesCdnFirst(request) {
  return siteCdnFetch(request, GAMES_CDN_BASE).then(function (response) {
    if (response.ok || response.status === 304) return withSiteCache(response);
    if (response.status >= 300 && response.status < 400) return response;
    return bucketFetch(request);
  }).catch(function () {
    return bucketFetch(request);
  });
}

function chatCdnFirst(request) {
  return siteCdnFetch(request, CHAT_CDN_BASE).then(function (response) {
    if (response.ok || response.status === 304) return withSiteCache(response);
    if (response.status >= 300 && response.status < 400) return response;
    return fetch(request);
  }).catch(function () {
    return fetch(request);
  });
}

/* Large Class of '09 media comes from raw GitHub; small runtime files stay in R2.
 * raw GitHub hides Content-Range on cross-origin reads, which breaks video, so
 * never send Range and return one full 200 response with the right file type. */
var RAW_SLUGS = {"ecology-notes-d4cbc3": "class-of-09", "geography-drill-d4d896": "the-re-up", "robotics-reading-873677": "the-flip-side"};
var RAW_BASE = "https://raw.githubusercontent.com/GLAXYIAS/class-of-09s/main/";
var RAW_TYPES = {webm: "video/webm", mp4: "video/mp4", ogv: "video/ogg", mkv: "video/x-matroska",
  mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml"};
function rawMediaUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return null;
    var m = /^\/lessons\/([a-z0-9-]+)\/(game\/.+)$/.exec(sitePath(decodeURIComponent(u.pathname)));
    if (!m || !Object.prototype.hasOwnProperty.call(RAW_SLUGS, m[1])) return null;
    return RAW_BASE + RAW_SLUGS[m[1]] + "/" + m[2].split("/").map(encodeURIComponent).join("/") + u.search;
  } catch (e) { return null; }
}
function rawMediaFetch(request, raw) {
  return fetch(raw, {method: request.method === "HEAD" ? "HEAD" : "GET", mode: "cors", credentials: "omit"}).then(function (r) {
    if (!r.ok) return localFirst(request);
    var ext = "";
    try { ext = (new URL(raw).pathname.split(".").pop() || "").toLowerCase(); } catch (e) {}
    var type = RAW_TYPES[ext];
    if (!type) return withSiteCache(r);
    var h = new Headers(r.headers);
    h.set("content-type", type);
    return withSiteCache(new Response(r.body, {status: r.status, statusText: r.statusText, headers: h}));
  }).catch(function () { return localFirst(request); });
}
function gameResponse(request) {
  if (!GAMES_FROM_BUCKET || !isGameUrl(request.url)) return fetch(request);
  var raw = rawMediaUrl(request.url);
  if (raw) return rawMediaFetch(request, raw);
  if (isBucketAsset(new URL(request.url).pathname)) return bucketFetch(request);
  return gamesCdnFirst(request);
}


/* ---- Game close guard -----------------------------------------------------
 * Pages under /g/ (and old /Games/) are game pages, so add the small guard script to their
 * HTML. It asks the browser to confirm before a game tab is closed. Games that
 * open in the site's about:blank game tab are handled on the home page itself;
 * this covers games opened directly. Any failure returns the page untouched.
 *
 * The tag uses the full site address, not a root path. Some game pages carry a
 * <base href> pointing at a CDN, which would send a root-path script to the
 * CDN and leave the game without the warning.
 */
var CLOSE_GUARD_TAG = '<script src="' + self.location.origin + SITE_BASE + '/study-tools/exit-check.js?v=20261225popups1"></script>';
var TOS_GATE_TAG = '<script src="' + self.location.origin + SITE_BASE + '/study-tools/agreement-gate.js?v=20261224keep2" defer></script>';

var PROGRESS_KEEPER_TAG = '<script src="' + self.location.origin + SITE_BASE + '/study-tools/progress-keeper.js?v=20261224keep2"></script>';

function injectCloseGuard(html) {
  /* Some game pages still carry older version tags for these helpers.
     Move them to the current versions so a cached copy cannot keep the
     old popups on. */
  html = html.replace(/(exit-check\.js)\?v=[A-Za-z0-9._-]+/g, '$1?v=20261225popups1')
             .replace(/(site-helper\.js)\?v=[A-Za-z0-9._-]+/g, '$1?v=20261225popups2');
  var add = '';
  if (html.indexOf('exit-check.js') === -1 && html.indexOf('nx-close-guard.js') === -1) add += CLOSE_GUARD_TAG;
  if (html.indexOf('agreement-gate.js') === -1) add += TOS_GATE_TAG;
  var keep = html.indexOf('progress-keeper.js') === -1 ? PROGRESS_KEEPER_TAG : '';
  if (!keep && !add) return html;
  /* The old-save script goes first in <head>, before the game's own scripts. */
  if (keep) {
    var headAt = html.search(/<head\b[^>]*>/i);
    if (headAt !== -1) {
      var headEnd = html.indexOf('>', headAt);
      if (headEnd !== -1) {
        html = html.slice(0, headEnd + 1) + keep + html.slice(headEnd + 1);
        keep = '';
      }
    }
  }
  if (keep) {
    /* No <head> tag: add after the doctype (never before it, or the browser
     * drops into quirks mode), else at the very start. */
    var top = html.match(/^\s*<!doctype[^>]*>/i);
    if (top) html = html.slice(0, top[0].length) + keep + html.slice(top[0].length);
    else html = keep + html;
  }
  if (!add) return html;
  var at = html.search(/<\/head\s*>/i);
  if (at !== -1) return html.slice(0, at) + add + html.slice(at);
  at = html.search(/<body[^>]*>/i);
  if (at !== -1) {
    var end = html.indexOf('>', at);
    if (end !== -1) return html.slice(0, end + 1) + add + html.slice(end + 1);
  }
  /* A page with neither tag: keep the old-save script first, then add the
   * guards. If no old-save script is there, add after the doctype, never
   * before it, or the browser drops into quirks mode and lays the game out
   * differently. */
  var pkAt = html.indexOf(PROGRESS_KEEPER_TAG);
  if (pkAt !== -1) {
    return html.slice(0, pkAt + PROGRESS_KEEPER_TAG.length) + add + html.slice(pkAt + PROGRESS_KEEPER_TAG.length);
  }
  var doctype = html.match(/^\s*<!doctype[^>]*>/i);
  if (doctype) return html.slice(0, doctype[0].length) + add + html.slice(doctype[0].length);
  return add + html;
}

function guardGamePage(request) {
  return gameResponse(request).then(function (response) {
    var copy = response.clone();
    try {
      var type = response.headers.get('content-type') || '';
      if (!response.ok || !/text\/html/i.test(type)) return response;
      return response.text().then(function (html) {
        var next = injectCloseGuard(html);
        // The body changed, so the bucket's validators must not travel with it.
        // content-length/content-encoding already describe the old body too.
        var headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        headers.delete('etag');
        headers.delete('last-modified');
        headers.delete('content-md5');
        return new Response(next, {
          status: response.status,
          statusText: response.statusText,
          headers: headers
        });
      }).catch(function () {
        return copy;
      });
    } catch (e) {
      return copy;
    }
  });
}

/* ---- Game sites outside /g/ ----------------------------------------------
 * Eaglercraft, Veck and Bitcoin Clicker are published as separate GitHub
 * Pages projects under this address, so their HTML never passes through the
 * /g/ branch. Add only the close guard to those pages.
 *
 * Two of those pages are tens of megabytes of inlined game data, so the page
 * is not copied into a string. The stream is passed through until the first
 * </head> and the small tag is inserted there.
 */
var EXTRA_GAME_PATH = /^\/(?:eagler-forge|eaglercraft[a-z0-9-]*|veck\.io|Bitcoin-clicker)(?:\/|$)/i;

function isExtraGameUrl(url) {
  try {
    var u = new URL(url);
    return u.origin === self.location.origin && EXTRA_GAME_PATH.test(u.pathname);
  } catch (e) {
    return false;
  }
}

function injectGuardStream(body) {
  var reader = body.getReader();
  var encoder = new TextEncoder();
  var tag = encoder.encode(CLOSE_GUARD_TAG);
  var head = encoder.encode('<head');
  var close = encoder.encode('>');
  var pending = new Uint8Array(0);
  var seen = 0;
  var inserted = false;
  var lastResort = false;
  var headAt = -1;

  function find(buf, needle, from) {
    var last = buf.length - needle.length;
    outer:
    for (var i = from || 0; i <= last; i++) {
      for (var j = 0; j < needle.length; j++) {
        if (buf[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  /* Read only when the page is ready for more. The old version read as fast
     as the network could send, which held a whole 70 MB game in memory. */
  return new ReadableStream({
    pull: function (controller) {
      return reader.read().then(function (step) {
        if (step.done) {
          if (!inserted) {
            if (pending.length) controller.enqueue(pending);
            controller.enqueue(tag);
            inserted = true;
          } else if (lastResort) {
            controller.enqueue(tag);
            lastResort = false;
          }
          controller.close();
          return;
        }
        if (inserted) {
          controller.enqueue(step.value);
          return;
        }
        var chunk = step.value;
        seen += chunk.length;
        var merged = new Uint8Array(pending.length + chunk.length);
        merged.set(pending, 0);
        merged.set(chunk, pending.length);
        pending = new Uint8Array(0);

        if (headAt === -1) headAt = find(merged, head);
        if (headAt !== -1) {
          var at = find(merged, close, headAt + head.length);
          if (at !== -1) {
            /* Put the guard just after <head>, before a page's huge inline
               game script, so it starts even on the 70 MB clients. */
            controller.enqueue(merged.subarray(0, at + 1));
            controller.enqueue(tag);
            controller.enqueue(merged.subarray(at + 1));
            inserted = true;
            return;
          }
          /* Keep the opening tag until its closing '>' arrives. */
          if (headAt > 0) controller.enqueue(merged.subarray(0, headAt));
          pending = merged.slice(headAt);
          headAt = 0;
          if (pending.length > 64 * 1024) {
            controller.enqueue(pending);
            pending = new Uint8Array(0);
            inserted = true;
          }
          return;
        }
        /* Keep the possible start of a split <head, release the rest. */
        var keep = Math.min(merged.length, head.length - 1);
        if (merged.length > keep) controller.enqueue(merged.subarray(0, merged.length - keep));
        pending = merged.slice(merged.length - keep);
        if (seen > 2 * 1024 * 1024) {
          /* No head in the first 2 MB: give the page back as it came. */
          if (pending.length) controller.enqueue(pending);
          pending = new Uint8Array(0);
          inserted = true;
          lastResort = true;
        }
      }).catch(function (error) {
        controller.error(error);
      });
    },
    cancel: function (reason) {
      try { reader.cancel(reason); } catch (e) {}
    }
  });
}

function guardExtraGamePage(request) {
  return fetch(request).then(function (response) {
    var type = response.headers.get('content-type') || '';
    if (!response.ok || !/text\/html/i.test(type) || !response.body) return response;
    var headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    headers.delete('etag');
    headers.delete('last-modified');
    headers.delete('content-md5');
    return new Response(injectGuardStream(response.body), {
      status: response.status,
      statusText: response.statusText,
      headers: headers
    });
  }).catch(function () {
    return new Response('The game could not load. Check your connection and try again.', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  });
}

function legacyGameCode(slug) {
  if (!slug) return Promise.resolve('');
  if (slug === 'GameSaveData') return Promise.resolve('_sync');
  if (slug.charAt(0) === '_') return Promise.resolve(slug);
  try {
    var data = new TextEncoder().encode('nx-g-' + slug);
    return crypto.subtle.digest('SHA-1', data).then(function (buf) {
      var b = new Uint8Array(buf), h = '';
      for (var i = 0; i < 6; i++) h += (b[i] < 16 ? '0' : '') + b[i].toString(16);
      return h;
    });
  } catch (e) { return Promise.resolve(''); }
}
var CHAT_OLD_FILES = {"chat-room.html":"group-room.html","chat-room.css":"group-room.css","chat-app.js":"group-app.js","chat-bootstrap-fixes.js":"group-fixes.js","chat-image-safety-filter.css":"image-filter.css","chat-image-safety-filter.js":"image-filter.js","chat-linkify.js":"link-notes.js","chat-media-messages.js":"media-notes.js","chat-message-actions.js":"note-actions.js","chat-sign-in-pass.js":"student-pass.js","chat-speedups.js":"group-speedups.js","chat-voice-channel.js":"group-call-channel.js","chat.html":"groups.html","voice-call.html":"group-call.html","voice-call-app.js":"group-call-app.js","voice-call-embed.css":"group-call-embed.css","voice-call.css":"group-call.css","voice.html":"calls.html","image-lightbox.css":"lightbox.css","image-lightbox.js":"lightbox.js","private-message-fetch-fix.js":"direct-note-fetch-fix.js","private-message-label-fix.js":"direct-note-label-fix.js","private-message-log.css":"direct-note-log.css","push-notification-test.html":"reminder-test.html","push-notification-worker.js":"reminder-worker.js","push-test.html":"reminder-check.html","sw.js":"offline-worker.js"};
function legacyChatRedirect(request) {
  var u = new URL(request.url);
  var p = sitePath(u.pathname);
  if (p !== '/chat' && p.indexOf('/chat/') !== 0) return null;
  var rest = p === '/chat' ? '' : p.slice(6);
  if (!rest) rest = 'chat-room.html';
  var cut = rest.indexOf('/');
  var first = cut === -1 ? rest : rest.slice(0, cut);
  var tail = cut === -1 ? '' : rest.slice(cut);
  if (Object.prototype.hasOwnProperty.call(CHAT_OLD_FILES, first)) first = CHAT_OLD_FILES[first];
  return u.origin + SITE_BASE + GROUPS_BASE + '/' + first + tail + u.search;
}
function legacyMediaRedirect(request) {
  var u = new URL(request.url);
  var m = /^\/(?:g|Games)\/_dl(?:\/(.*))?$/.exec(sitePath(u.pathname));
  if (!m) return null;
  return u.origin + SITE_BASE + LESSONS_MEDIA + (m[1] ? '/' + m[1] : '') + u.search;
}
function legacyGameRedirect(request) {
  var old = new URL(request.url);
  var oldPath = sitePath(old.pathname);
  var home = old.origin + SITE_BASE + '/' + old.search;
  if (oldPath === '/Games' || oldPath === '/Games/' || oldPath === '/g' || oldPath === '/g/') {
    return Promise.resolve(Response.redirect(home, 301));
  }
  var rest, needHash;
  if (oldPath.indexOf('/Games/') === 0) { rest = oldPath.slice(7); needHash = true; }
  else if (oldPath.indexOf('/g/') === 0) { rest = oldPath.slice(3); needHash = false; }
  else return Promise.resolve(Response.redirect(home, 301));
  var cut = rest.indexOf('/');
  var slug = cut === -1 ? rest : rest.slice(0, cut);
  var tail = cut === -1 ? '' : rest.slice(cut);
  if (!slug) return Promise.resolve(Response.redirect(home, 301));
  if (slug === 'viewer.html') {
    return Promise.resolve(Response.redirect(old.origin + SITE_BASE + '/lessons/study-viewer.html' + old.search, 301));
  }
  if (slug.charAt(0) === '_') {
    if (slug === '_covers') {
      return Promise.resolve(Response.redirect(old.origin + SITE_BASE + '/lessons/book-covers' + tail.replace(/^\/actual(?=\/|$)/, '/photos') + old.search, 301));
    }
    return Promise.resolve(Response.redirect(home, 301));
  }
  var codePromise = needHash ? legacyGameCode(slug) : Promise.resolve(slug);
  return codePromise.then(function (code) {
    var newSlug = slugForCode(code);
    var target = newSlug ? old.origin + SITE_BASE + LESSONS_BASE + '/' + newSlug + (tail || '/') + old.search : home;
    return Response.redirect(target, 301);
  });
}
function legacySyncRedirect(request) {
  var u = new URL(request.url);
  var m = /^\/(?:g|Games)\/(?:GameSaveData|_sync)(?:\/(.*))?$/.exec(sitePath(u.pathname));
  if (!m) return null;
  var rest = m[1] || '';
  if (rest === 'sync.js' || rest === 'auto-save.js') rest = 'progress.js';
  else if (rest === 'cloud-sync.js' || rest === 'cloud-save-hotfix.js') rest = 'cloud-progress.js';
  return u.origin + SITE_BASE + LESSONS_RECORDS + '/' + rest + u.search;
}
var LEGACY_SCRIPT_PATHS = {
  '/JS/adblock.js': '/study-tools/site-helper.js',
  '/JS/ad-blocker.js': '/study-tools/site-helper.js',
  '/JS/leave-confirmation.js': '/study-tools/exit-check.js',
  '/JS/terms-of-service-gate.js': '/study-tools/agreement-gate.js',
  '/JS/tos-gate.js': '/study-tools/agreement-gate.js',
  '/js/tos-gate.js': '/study-tools/agreement-gate.js',
  '/JS/cdn-resilient.js': '/study-tools/fetch-retry.js',
  '/JS/cdn-fetch-retry.js': '/study-tools/fetch-retry.js',
  '/JS/nx-audio-watchdog.js': '/study-tools/sound-keepalive.js',
  '/JS/audio-watchdog.js': '/study-tools/sound-keepalive.js',
  '/JS/start-hint.js': '/study-tools/start-tips.js',
  '/JS/flash-fix.js': '/study-tools/media-fix.js',
  '/emulator/loader.js': '/virtual-lab/start.js',
  '/emulator/emulator-loader.js': '/virtual-lab/runtime-loader.js',
  '/emulator/emulator.min.js': '/virtual-lab/study-runtime.min.js',
  '/emulator/emulator.min.css': '/virtual-lab/study-runtime.min.css',
  '/fonts/sc.woff2': '/typefaces/study-text.woff2',
  '/CSS/sc-font.css': '/study-styles/page-font.css',
  '/BAN/account-guard.css': '/student-services/student-check.css',
  '/BAN/account-guard.js': '/student-services/student-check.js',
  '/CSS/black-orange-theme.css': '/study-styles/autumn-theme.css',
  '/CSS/filter-window.css': '/study-styles/lesson-window.css',
  '/CSS/main-site.css': '/study-styles/site.css',
  '/CSS/membership-benefits.css': '/study-styles/plan-benefits.css',
  '/CSS/sign-in-gate.css': '/study-styles/portal-gate.css',
  '/CSS/upgrade-pack-features.css': '/study-styles/extra-features.css',
  '/Canvas/canvas-customization.js': '/whiteboard/board-layout.js',
  '/Canvas/canvas-dashboard-tools.js': '/whiteboard/board-tools.js',
  '/Canvas/canvas-import-request.txt': '/whiteboard/board-notes.txt',
  '/Cloaks/cloak-sites.js': '/study-tabs/tab-sites.js',
  '/JS/account-handle.js': '/study-tools/account-name.js',
  '/JS/account-sign-in.js': '/study-tools/account-gate.js',
  '/JS/ai-chat-assistant.js': '/study-tools/study-buddy.js',
  '/JS/api-config.js': '/study-tools/site-config.js',
  '/JS/base64-test-data.txt': '/study-tools/sample-notes.txt',
  '/JS/blank-tab-launcher.js': '/study-tools/tab-launcher.js',
  '/JS/catalog-extras.js': '/study-tools/lesson-extras.js',
  '/JS/cdn-check-test.txt': '/study-tools/network-check.txt',
  '/JS/debug-button-visibility.js': '/study-tools/button-visibility.js',
  '/JS/emoji-icon-replacer.js': '/study-tools/emoji-replacer.js',
  '/JS/empty-delete-test-file.txt': '/study-tools/delete-me.txt',
  '/JS/external-packs.js': '/study-tools/extra-lessons.js',
  '/JS/filter-window.js': '/study-tools/notes-window.js',
  '/JS/frame-tab-fix.js': '/study-tools/tab-opener.js',
  '/JS/icon-library.js': '/study-tools/icons.js',
  '/JS/link-overrides.js': '/study-tools/link-fixes.js',
  '/JS/membership-benefits.js': '/study-tools/plan-info.js',
  '/JS/mobile-navigation-menu.js': '/study-tools/mobile-menu.js',
  '/JS/nullx-app.js': '/study-tools/study-app.js',
  '/JS/pin-lock-screen.js': '/study-tools/pin-lock.js',
  '/JS/poll-popup.js': '/study-tools/survey-popup.js',
  '/JS/production-stopped-notice.js': '/study-tools/notice-banner.js',
  '/JS/profile-card-controller.js': '/study-tools/student-card.js',
  '/JS/profile-popup.js': '/study-tools/student-popup.js',
  '/JS/site-preferences.js': '/study-tools/study-preferences.js',
  '/JS/site-voice-calls.js': '/study-tools/group-call-widget.js',
  '/JS/tab-cloak-presets.js': '/study-tools/tab-titles.js',
  '/JS/unavailable-list.js': '/study-tools/missing-lessons.js',
  '/JS/upgrade-pack-features.js': '/study-tools/extra-features.js',
  '/Login/username-validation.js': '/portal/name-check.js',
  '/Newhomepage/devtools-console.css': '/dashboard/tools-console.css',
  '/Newhomepage/mesh-background.css': '/dashboard/mesh-background.css',
  '/Newhomepage/mesh-background.js': '/dashboard/mesh-background.js',
  '/Newhomepage/new-homepage.css': '/dashboard/dashboard.css',
  '/Newhomepage/new-homepage.js': '/dashboard/dashboard.js',
  '/Newhomepage/theme-boot-loader.js': '/dashboard/theme-loader.js',
  '/Newhomepage/theme-color-overrides.css': '/dashboard/color-overrides.css',
  '/Newhomepage/theme-runtime-styles.css': '/dashboard/runtime-styles.css',
  '/Settings/legacy-settings-controls.js': '/preferences/classic-controls.js',
  '/Settings/legacy-settings-styles.css': '/preferences/classic-styles.css',
  '/Settings/new-settings-page.css': '/preferences/options.css',
  '/Settings/new-settings-page.js': '/preferences/options.js',
  '/Settings/previews/crimson.svg': '/preferences/previews/maple.svg',
  '/Settings/previews/cyan.svg': '/preferences/previews/sky.svg',
  '/Settings/previews/emerald.svg': '/preferences/previews/forest.svg',
  '/Settings/previews/gold.svg': '/preferences/previews/wheat.svg',
  '/Settings/previews/mono.svg': '/preferences/previews/graphite.svg',
  '/Settings/previews/orange.svg': '/preferences/previews/apricot.svg',
  '/Settings/previews/purple.svg': '/preferences/previews/lavender.svg',
  '/Settings/settings-backgrounds.css': '/preferences/backgrounds.css',
  '/Settings/settings-page-controller.js': '/preferences/preferences.js',
  '/ad-blocker-service-worker.js': '/study-helper.js',
  '/api/login.js': '/office-hours/sign-in.js',
  '/api/moderate.js': '/office-hours/review.js',
  '/calculator/calculator.css': '/math-lab/math-lab.css',
  '/calculator/python-calculator-engine.py': '/math-lab/graphing-engine.py',
  '/calculator/python-calculator.js': '/math-lab/graphing.js',
  '/chat/push-notification-worker.js': '/study-groups/reminder-worker.js',
  '/chat/sw.js': '/study-groups/offline-worker.js',
  '/customcrosshair/crosshair-loader.js': '/focus-pointers/pointer-loader.js',
  '/customcrosshair/cyan-hud.js': '/focus-pointers/cyan-pointer.js',
  '/customcrosshair/gold-lock.js': '/focus-pointers/gold-pointer.js',
  '/customcrosshair/inverted-mouse-cursor.js': '/focus-pointers/inverted-pointer.js',
  '/customcrosshair/minimal-dot.js': '/focus-pointers/minimal-pointer.js',
  '/customcrosshair/mono-sharp.js': '/focus-pointers/mono-pointer.js',
  '/customcrosshair/neon-pulse.js': '/focus-pointers/neon-pointer.js',
  '/customcrosshair/none.js': '/focus-pointers/none-pointer.js',
  '/customcrosshair/purple-tactical.js': '/focus-pointers/purple-pointer.js',
  '/customcrosshair/red-reticle.js': '/focus-pointers/red-pointer.js',
  '/developer-tools.js': '/study-console.js',
  '/downloads/fullbright-eaglercraft-26.2.zip': '/resources/starter-kit.zip',
  '/downloads/xray-eaglercraft-26.2.zip': '/resources/study-kit.zip',
  '/emulator/compression/extract7z.js': '/virtual-lab/compression/extract7z.js',
  '/emulator/cores/pcsx_rearmed-legacy-wasm.data': '/virtual-lab/cores/pcsx_rearmed-legacy-wasm.data',
  '/emulator/cores/pcsx_rearmed-wasm.data': '/virtual-lab/cores/pcsx_rearmed-wasm.data',
  '/emulator/cores/reports/pcsx_rearmed.json': '/virtual-lab/cores/reports/pcsx_rearmed.json',
  '/emulator/localization/en-US.json': '/virtual-lab/localization/en-US.json',
  '/emulator/version.json': '/virtual-lab/release.json',
  '/extras/placeholder.py': '/activities/placeholder.py',
  '/extras/shortcuts.css': '/activities/study-links.css',
  '/extras/shortcuts.js': '/activities/study-links.js',
  '/favorites/starred.js': '/reading-list/highlights.js',
  '/fonts/OFL.txt': '/typefaces/OFL.txt',
  '/fullbright-src/build-fullbright-mod.py': '/light-unit/build-light.py',
  '/fullbright-src/fullbright-lightmap-shader.fsh': '/light-unit/lightmap.fsh',
  '/fullbright-src/fullbright-mod.lua': '/light-unit/module.lua',
  '/g/_sync/cloud-sync.js': '/lessons/_records/cloud-progress.js',
  '/g/_sync/sync.js': '/lessons/_records/progress.js',
  '/imgs/default-avatar.png': '/pictures/student-avatar.png',
  '/imgs/default-profile-picture.jpeg': '/pictures/student-photo.jpeg',
  '/imgs/nullx-logo.png': '/pictures/study-hall-logo.png',
  '/polls/polls-page.css': '/surveys/surveys.css',
  '/polls/polls-page.js': '/surveys/surveys.js',
  '/premium/early-access.json': '/study-plans/early-access.json',
  '/premium/premium-plans.css': '/study-plans/plans.css',
  '/premium/premium-plans.js': '/study-plans/plans.js',
  '/premium/upcoming-features.json': '/study-plans/upcoming.json',
  '/profile/profile-page.css': '/student-profile/profile.css',
  '/profile/profile-page.js': '/student-profile/profile.js',
  '/scan-github-repos.py': '/check-repos.py',
  '/scripts/build-unavailable-list.cjs': '/page-scripts/build-missing-list.cjs',
  '/scripts/fix-main-js.cjs': '/page-scripts/patch-main.cjs',
  '/scripts/scramble-page-text.py': '/page-scripts/pack-pages.py',
  '/scripts/sharpen-tags.py': '/page-scripts/clean-tags.py',
  '/scripts/strip-ads.cjs': '/page-scripts/remove-ad-slots.cjs',
  '/themes/shared-page-theme.js': '/appearance/page-theme.js',
  '/themes/theme-engine.js': '/appearance/theme-engine.js',
  '/themes/theme-palettes.css': '/appearance/palettes.css',
  '/tools/fonts/Geist-VariableFont_wght.ttf': '/font-tools/fonts/Study-Base.ttf',
  '/tools/fonts/OFL.txt': '/font-tools/fonts/OFL.txt',
  '/tools/mirror-new-pages.sh': '/font-tools/sync-pages.sh',
  '/tools/obfuscate.py': '/font-tools/page-font.py',
  '/xray-src/build-xray-mod.py': '/blocks-unit/build-blocks.py',
  '/xray-src/png_codec.py': '/blocks-unit/image-codec.py',
  '/xray-src/xray-block-models.txt': '/blocks-unit/block-list.txt',
  '/xray-src/xray-lightmap-shader.fsh': '/blocks-unit/lightmap.fsh',
  '/xray-src/xray-mod.lua': '/blocks-unit/module.lua',
  '/xray-src/xray-terrain-shader.fsh': '/blocks-unit/terrain.fsh'
};
function legacyScriptRedirect(request) {
  var u = new URL(request.url);
  var p = sitePath(u.pathname);
  if (Object.prototype.hasOwnProperty.call(LEGACY_SCRIPT_PATHS, p)) {
    return u.origin + SITE_BASE + LEGACY_SCRIPT_PATHS[p] + u.search;
  }
  if (p.indexOf('/emulator/') === 0) {
    return u.origin + SITE_BASE + '/virtual-lab/' + p.slice('/emulator/'.length) + u.search;
  }
  return null;
}
self.addEventListener('fetch', function (event) {
  var request = event.request;
  var isRead = request.method === 'GET' || request.method === 'HEAD';
  if (isRead) {
    var legacySync = legacySyncRedirect(request);
    if (legacySync) {
      event.respondWith(Response.redirect(legacySync, 301));
      return;
    }
    var legacyMedia = legacyMediaRedirect(request);
    if (legacyMedia) {
      event.respondWith(Response.redirect(legacyMedia, 301));
      return;
    }
    var legacyChat = legacyChatRedirect(request);
    if (legacyChat) {
      event.respondWith(Response.redirect(legacyChat, 301));
      return;
    }
    var legacyScript = legacyScriptRedirect(request);
    if (legacyScript) {
      event.respondWith(Response.redirect(legacyScript, 301));
      return;
    }
    if (isLegacyGameUrl(request.url)) {
      event.respondWith(legacyGameRedirect(request));
      return;
    }
  }
  if (isRead && isChatUrl(request.url)) {
    event.respondWith(chatCdnFirst(request));
    return;
  }
  if (request.method === 'GET' && request.mode === 'navigate' && isGameUrl(request.url)) {
    event.respondWith(guardGameAccount(request));
    return;
  }
  if (isRead && isGameUrl(request.url)) {
    event.respondWith(gameResponse(request));
    return;
  }
  if (request.method === 'GET' && request.mode === 'navigate' && isExtraGameUrl(request.url)) {
    event.respondWith(guardExtraGamePage(request));
    return;
  }
  if (request.method !== 'GET' || !isAd(request.url)) return;
  var type = request.destination || '';
  var body = type === 'script' ? '/* blocked ad script */' : '';
  event.respondWith(new Response(body, {
    status: 200,
    headers: { 'content-type': type === 'script' ? 'text/javascript' : 'text/plain' }
  }));
});
