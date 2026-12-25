/* Study Hall old-save rescue.
 *
 * Runs first on every lesson page, before the game's own scripts.
 *
 * 1. Browser storage (localStorage / sessionStorage):
 *    Saves that games keyed by their old page address are copied to the new
 *    /lessons/<slug>/... address. This covers:
 *      - /g/<code>/...:save, /g/<name>/...:save, /Games/<name>/...:save
 *        (OpenFL / Lime, HaxeFlixel and similar games)
 *      - /UBG/g/... and /UBG/Games/... variants (saves from the old
 *        glaeesas.github.io/UBG site address)
 *      - full web addresses of those old pages
 *      - Ruffle Flash saves keyed "<host>/<SWF path>/<save>" (old SWF paths
 *        under /g/_dl/ or /Games/_dl/ now live under /lessons/_media/)
 *    Old keys are left in place.
 *
 * 2. IndexedDB:
 *    a) Unity WebGL keeps PlayerPrefs and saved files in the "/idbfs"
 *       database under "/idbfs/<md5 of page folder URL>/...". The records
 *       saved under the md5 of the old page folder (/g/<code>, /g/<name>,
 *       /Games/<name>, /UBG/... on the old addresses) are copied to the
 *       md5 of the new /lessons/<slug>/ folder.
 *    b) Emscripten IDBFS save databases named "EM_FS_" + the page path
 *       get the same old-folder to new-folder copy.
 *    Both run inside the game's indexedDB.open() call and finish before the
 *    game gets the database, so it reads the old records on the first try.
 *    Old records and databases stay in place.
 */
(function () {
  'use strict';

  var INFO = {"acoustics-drill-43cc3b":["caa65c43cc3b","wheely-2"],"acoustics-drill-7c453b":["fb032c7c453b","super-smash-flash"],"acoustics-drill-91b3bb":["e0ffeb91b3bb","strikeforce-kitty-league"],"acoustics-drill-b9693b":["803541b9693b","papas-freezeria"],"acoustics-guide-8b4b8b":["115e4d8b4b8b","santy"],"acoustics-guide-a7530b":["5a092ea7530b","aceattorernefgsdg"],"acoustics-handout-0aea5b":["0e44c10aea5b","another-world"],"acoustics-handout-279b5b":["2613d0279b5b","stickman-kingdom-clash"],"acoustics-quiz-735c3b":["031e44735c3b","silver"],"acoustics-reading-2e81cb":["4bfcdc2e81cb","lonewolf"],"acoustics-reading-407ecb":["453a0f407ecb","backyard-football"],"acoustics-reading-9d864b":["44e58e9d864b","fancy-pants-adventures"],"acoustics-recap-5c0f4b":["e0f71d5c0f4b","barry-has-a-secret"],"acoustics-reference-3d11eb":["a35b313d11eb","segasonicthehedgehog"],"acoustics-review-3a8fdb":["414f043a8fdb","simcity-64"],"acoustics-summary-7d953b":["e59f1b7d953b","ages-of-conflict"],"acoustics-summary-b2f73b":["fcf7aab2f73b","bounty-of-one"],"acoustics-unit-4ee9fb":["f0b7724ee9fb","skate-or-die"],"acoustics-unit-c6a17b":["4cc81ac6a17b","grey-box-testing"],"acoustics-worksheet-3c55ab":["0a80603c55ab","BSV"],"acoustics-worksheet-6f54ab":["031d206f54ab","zuma"],"acoustics-worksheet-e11a2b":["2f72d7e11a2b","castlevania-2"],"acoustics-worksheet-fefc6b":["fe1138fefc6b","sonic-battle"],"algebra-activity-345760":["488096345760","sandtris"],"algebra-drill-716310":["c2ba8b716310","bubble-tanks-3"],"algebra-drill-f9e750":["3854d4f9e750","fnaf4"],"algebra-examples-bd0230":["8ab161bd0230","etrianoddyssey"],"algebra-handout-355b30":["11e185355b30","time-shooter-2"],"algebra-lesson-16c600":["d36a4e16c600","defendyournuts"],"algebra-practice-69f260":["05dcb269f260","basketball-frvr"],"algebra-practice-f2e120":["38250ef2e120","enchain"],"algebra-project-089940":["d993f2089940","bomberman-hero"],"algebra-quiz-46c690":["bac95046c690","kill-the-ice-age-baby-adventure"],"algebra-quiz-d571d0":["c0a4a9d571d0","cover-orange-players-pack-3"],"algebra-reading-6f1ea0":["368e646f1ea0","earn-to-die"],"algebra-reading-a8db60":["2e432ea8db60","ancientsins"],"algebra-reference-66e8c0":["beacc366e8c0","slenderman-the-8-pages"],"algebra-reference-e1fb80":["a080b0e1fb80","papas-pizzeria"],"algebra-reference-f16d80":["a9f100f16d80","btd1"],"algebra-slides-48ceb0":["607dea48ceb0","earthbound-3"],"algebra-slides-4e5470":["82daf24e5470","stealth-assassin"],"algebra-slides-d4d730":["8d6f89d4d730","halflife"],"anatomy-drill-88b6f9":["e535fe88b6f9","amongus"],"anatomy-examples-580199":["3690c0580199","bloons"],"anatomy-guide-29afc9":["3099dd29afc9","storm-the-house-2"],"anatomy-guide-5d1049":["f04bb15d1049","alien-hominid-gba"],"anatomy-guide-7909c9":["676f457909c9","dadnme"],"anatomy-module-b612a9":["888cf5b612a9","space-company"],"anatomy-practice-1c58c9":["d2df981c58c9","unicycle-hero"],"anatomy-practice-4ad909":["6cf5094ad909","zelda2thelegendoflink"],"anatomy-reading-0d85c9":["42398a0d85c9","ballblast"],"anatomy-reading-74ab49":["50ce4374ab49","adventure capitalist"],"anatomy-recap-4cb209":["aeb2f54cb209","clear-vision-2"],"anatomy-recap-a2e3c9":["2ef9d7a2e3c9","earthbound"],"anatomy-recap-b21309":["d8d131b21309","trafficjam3d"],"anatomy-reference-2f5269":["bc89fa2f5269","subway-surfers-winter-holiday"],"anatomy-reference-98c729":["80de7f98c729","lasthorizon"],"anatomy-reference-a61ce9":["0e5300a61ce9","raftwars"],"anatomy-slides-151059":["3559f7151059","awesome-tanks-2"],"art-activity-5aa23c":["a0dfcb5aa23c","station-meltdown"],"art-activity-5f70bc":["c488ba5f70bc","IMT"],"art-activity-a77abc":["17117ea77abc","sonicinsm64"],"art-activity-e10c7c":["7fc9fee10c7c","waluigitacostand"],"art-examples-7db40c":["4683297db40c","upgradecomplete"],"art-examples-b8230c":["a57669b8230c","fancypantsadventure"],"art-examples-ed928c":["20bc92ed928c","baseballbros"],"art-guide-325d3c":["1c989e325d3c","edelweiss"],"art-guide-356afc":["c7993f356afc","DeadSignal"],"art-guide-dadafc":["b6990ddadafc","subway-surfers-new-orleans"],"art-handout-0c910c":["4ba7c70c910c","slicemaster"],"art-handout-30d74c":["66b95930d74c","bitburner"],"art-handout-5c724c":["ea48345c724c","leverwarriors"],"art-practice-7252bc":["3a39877252bc","10-minutes-till-dawn"],"art-recap-e7813c":["76506de7813c","snail-bob"],"art-reference-08f1dc":["54ad1908f1dc","street-fighter-2"],"art-reference-7ecc5c":["fc48057ecc5c","streets-of-rage-3"],"art-review-1eeb0c":["98f7ed1eeb0c","bergentruck-201x"],"art-review-25200c":["22a9ef25200c","hill-climb-racing-lite"],"art-review-b4108c":["4b85aeb4108c","subway-surfers-st-petersburg"],"art-slides-02d80c":["35022502d80c","running-fred"],"art-slides-7473cc":["8120927473cc","asmallworldcup"],"art-slides-a2648c":["3240c4a2648c","sierra-7"],"art-summary-cd6a2c":["f4f590cd6a2c","general-chaos"],"art-unit-5caaec":["2b13ef5caaec","super-smash-flash-2"],"astronomy-guide-b3cd32":["322bc7b3cd32","ultimate-mortal-kombat-3"],"astronomy-lab-a051a2":["ff083ca051a2","warfare1944"],"astronomy-lesson-fdc392":["a1e086fdc392","lozoracleofseasons"],"astronomy-module-a50b92":["adcc7ba50b92","striker-dummies"],"astronomy-notes-567bc2":["7e12e0567bc2","fashion-battle"],"astronomy-quiz-d622a2":["45bcd7d622a2","cannon-balls-3d"],"astronomy-reading-948932":["475603948932","scarlet-shift"],"astronomy-reading-eb3632":["68e6a7eb3632","roadoffury"],"astronomy-recap-cd36f2":["ef505ccd36f2","dukenukem3d"],"astronomy-reference-7d2d52":["af833f7d2d52","bouncybasketball"],"astronomy-review-ad93c2":["b86e8cad93c2","wheely"],"astronomy-slides-52cf02":["3a41e452cf02","galaga"],"astronomy-summary-9bd762":["fc78e49bd762","super-hot"],"astronomy-summary-f3f822":["50c2c2f3f822","buck-bumble"],"astronomy-summary-f96c62":["d51045f96c62","crazy-plane-landing"],"astronomy-unit-27f862":["f527b427f862","dontescape"],"biology-examples-687b72":["d886ca687b72","scuba-bear"],"biology-examples-ad71b2":["34fee4ad71b2","cut-the-rope"],"biology-handout-521f72":["5922ea521f72","crazy-climber"],"biology-lab-135e52":["46faff135e52","getting-over-it"],"biology-lab-61e9d2":["e6b78461e9d2","stackball-io"],"biology-lab-9d4452":["305cda9d4452","seven-days"],"biology-lesson-7ce702":["7b7ece7ce702","hole-io"],"biology-lesson-8fd782":["d3ccc28fd782","shape-transform"],"biology-notes-02f272":["b98bc102f272","jetski-race"],"biology-notes-7608f2":["e11efc7608f2","airline"],"biology-notes-f5dcf2":["9b6bbff5dcf2","we-become-what-we-behold"],"biology-project-981642":["26abae981642","cyberbung-racing"],"biology-project-df55c2":["285187df55c2","defendyournuts2"],"biology-quiz-eb11d2":["85d576eb11d2","super-metroid"],"biology-reading-d0a162":["7564c8d0a162","super-mario-bros"],"biology-recap-64c7e2":["eb909d64c7e2","swords-and-sandals"],"biology-recap-6750e2":["0c9fb56750e2","goal-south-africa"],"biology-recap-bf5e22":["1a167cbf5e22","smash-karts"],"biology-reference-60b882":["6a541460b882","super-chibi-knight"],"biology-review-14dd72":["fd524d14dd72","cover-orange-journey-gangsters"],"biology-review-d5b532":["4810cdd5b532","yarsrevenge"],"biology-slides-4fc972":["da752f4fc972","amigo-pancho-5"],"biology-summary-7e90d2":["606f9b7e90d2","the-last-stand"],"biology-unit-8a7b92":["1f39628a7b92","carcrash3"],"biology-worksheet-1c3b02":["beed9e1c3b02","station-141"],"biology-worksheet-42bb02":["38070b42bb02","centipede"],"botany-activity-7c85c7":["0792a57c85c7","cover-orange-players-pack"],"botany-activity-b90347":["c5947db90347","super-star-car"],"botany-drill-41b477":["f3356f41b477","trucksim"],"botany-drill-7546f7":["ed72977546f7","clubby-the-seal"],"botany-drill-80c5f7":["45ca3f80c5f7","cats-love-cake-2"],"botany-handout-428097":["c69027428097","super-mario-kart"],"botany-handout-8a5c97":["6868b68a5c97","tiny-fishing"],"botany-handout-98f217":["fec19398f217","1"],"botany-lab-3431f7":["02462a3431f7","btd3"],"botany-lesson-54e8a7":["5092d754e8a7","fragen"],"botany-notes-65e397":["0a2df365e397","amigo-pancho-2"],"botany-notes-cdb757":["5af5edcdb757","bigneontowertinysquare"],"botany-practice-365147":["fdca59365147","bad-ice-cream-3"],"botany-project-5d7a27":["03c2775d7a27","stick-with-it"],"botany-project-bed1e7":["6910a4bed1e7","deadzed2"],"botany-quiz-7e8237":["1288a87e8237","balls-and-bricks-good"],"botany-reference-2c32e7":["5b39402c32e7","hipster-kickball"],"botany-reference-e46d67":["668cf5e46d67","backyard-baseball-09"],"botany-slides-af5757":["8c45ffaf5757","rooftop-snipers-2"],"botany-slides-cdb257":["0e653fcdb257","innkeeper"],"botany-summary-78e9b7":["26448478e9b7","blood"],"botany-summary-bbb537":["be516ebbb537","stackball"],"botany-unit-614bf7":["47f848614bf7","killover"],"calculus-drill-7db361":["37c9f27db361","bitplanes"],"calculus-guide-22b5b1":["67fadc22b5b1","rooftop-snipers"],"calculus-module-2bd351":["f273cc2bd351","qwop"],"calculus-notes-b14441":["ac84bab14441","short-life"],"calculus-practice-745771":["93c03a745771","apotris"],"calculus-practice-f5a271":["be6525f5a271","hobo-4"],"calculus-project-d84551":["0e5526d84551","bloons-player-pack-2"],"calculus-quiz-89df61":["aac93589df61","scale-the-depths"],"calculus-quiz-9e8061":["d8b2fe9e8061","burrito-bison-revenge"],"calculus-reading-621771":["908f3f621771","haunt-the-house"],"calculus-reading-84d531":["f31eac84d531","age-of-war-2"],"calculus-reference-b91e51":["20faa2b91e51","super-mario-world"],"calculus-unit-b5a9e1":["529c8cb5a9e1","angry-birds-space"],"calculus-worksheet-05d3d1":["668dc905d3d1","elytraflight"],"calculus-worksheet-3c5e11":["52e6653c5e11","swords-and-souls"],"calculus-worksheet-ebbd91":["f8d5c7ebbd91","underneath"],"cartography-activity-27fb0c":["d5872727fb0c","vaportrails"],"cartography-drill-298efc":["1d9666298efc","subway-surfers-barcelona"],"cartography-drill-986c3c":["aece6a986c3c","sentry-fortress"],"cartography-examples-a5fe9c":["b4daaca5fe9c","scribblenauts"],"cartography-notes-1ca2dc":["b69dd51ca2dc","black-knight"],"cartography-practice-88644c":["ae620688644c","snow-rider-3d"],"cartography-practice-ab368c":["a7d807ab368c","deltarune"],"cartography-quiz-e83a3c":["2fde22e83a3c","2048"],"cartography-review-5e4ddc":["dfd4495e4ddc","warioland4"],"cartography-review-b28a1c":["735951b28a1c","the-pit"],"cartography-slides-48e89c":["c8dbe048e89c","subway-surfers-beijing"],"cartography-worksheet-e784ac":["be789ce784ac","sonic-exe-original"],"chemistry-activity-141023":["585130141023","factoryballs3"],"chemistry-activity-4cc5e3":["7a03804cc5e3","basketrandom"],"chemistry-guide-7cbf23":["a13e037cbf23","golddiggerfrvr"],"chemistry-guide-cd9fe3":["458751cd9fe3","rocket-league"],"chemistry-lab-a82a53":["963d66a82a53","skibidi-toilet-io"],"chemistry-notes-8eb633":["4e3ca88eb633","shantae"],"chemistry-notes-bcf033":["8b221dbcf033","gimme-the-airpod"],"chemistry-project-000243":["e2ecd5000243","commander-keen-4"],"chemistry-project-11f243":["cf0aab11f243","clash-of-vikings"],"chemistry-project-f7fc83":["14947ef7fc83","ADOFAI"],"chemistry-quiz-61ba93":["8ed88b61ba93","ragdrop"],"chemistry-quiz-956253":["c644b5956253","space-bar-clicker"],"chemistry-quiz-b3a293":["0ca9f3b3a293","bad-ice-cream"],"chemistry-reading-9588a3":["a3d42f9588a3","run-3"],"chemistry-slides-3626b3":["63feb73626b3","blackjack-battle"],"chemistry-slides-76b673":["eb27c176b673","fisquarium"],"chemistry-slides-de96f3":["0517fede96f3","serving-up-madness"],"chemistry-summary-4d1113":["126cc74d1113","impossible-quiz-2"],"chemistry-unit-640d13":["0f89dc640d13","ragdoll-playground"],"civics-activity-5b25b5":["aba1fa5b25b5","cleanup-io"],"civics-activity-61c9b5":["ef34b561c9b5","satryn"],"civics-activity-88e675":["3e201d88e675","bad-piggies"],"civics-examples-2d1f85":["d124f82d1f85","basket-battle"],"civics-handout-814345":["235643814345","space-is-key"],"civics-lab-7e38e5":["f2fce57e38e5","lego-batman"],"civics-lab-a24125":["fcfa26a24125","steak-and-jake"],"civics-module-7c1fd5":["8cf1887c1fd5","fluidism"],"civics-notes-199c85":["bdc52c199c85","doodle-jump"],"civics-practice-63b1b5":["14b1c663b1b5","gran-turismo-2"],"civics-quiz-88c765":["53281a88c765","subway-surfers-iceland"],"civics-quiz-c9a125":["78f420c9a125","castlevania-aria-of-sorrow"],"civics-reading-95ce35":["3092e295ce35","snail-bob-3"],"civics-reading-b70df5":["a8f126b70df5","recoil"],"civics-recap-11e575":["d41e7311e575","deadestate"],"civics-slides-0f6d05":["1735f50f6d05","yoshisstrangequest"],"civics-slides-c2b405":["0eabe7c2b405","handshakes"],"civics-unit-aca1e5":["764e9aaca1e5","deepest-sword"],"coding-drill-48a3a8":["91cad848a3a8","leafblower"],"coding-drill-bc2368":["2c3e44bc2368","snowbrosgenesis"],"coding-drill-d835a8":["a8d936d835a8","kim-jong-un-tile-puzzle"],"coding-handout-399708":["db14e2399708","vanguard"],"coding-handout-4fe448":["23733e4fe448","adarkroom"],"coding-handout-be6708":["d45f76be6708","papas-burgeria"],"coding-handout-d349c8":["3f11edd349c8","sausage-flip"],"coding-lesson-7008d8":["a4fe057008d8","slope-2-player"],"coding-notes-9d2a08":["0d01e29d2a08","super-mario-63-redux"],"coding-practice-92bef8":["d4c6fb92bef8","storm-the-house-3"],"coding-project-ad5c98":["439c8cad5c98","earth-taken-3"],"coding-project-cf7698":["b6853fcf7698","stone-grass-mowing-simulator"],"coding-project-f38b18":["dfbd61f38b18","run2"],"coding-reading-b11b38":["ec1202b11b38","bigicetowertinysquare"],"coding-recap-2822b8":["3459182822b8","stick-rpg"],"coding-recap-2fabb8":["b927342fabb8","sonic-advance"],"coding-recap-846478":["c62114846478","badmondaysimulator"],"coding-reference-11a218":["106e0d11a218","whack-your-boss"],"coding-review-4d09c8":["9e2a5d4d09c8","goldeneye-007"],"coding-slides-4fb508":["3ef52b4fb508","car-eats-car-2-deluxe"],"coding-slides-94a148":["eebf1294a148","bitlife"],"coding-summary-273068":["5534dd273068","crazy-chicken-3d"],"coding-unit-7b2ce8":["a100af7b2ce8","super-mario-bros-2"],"debate-activity-31603f":["7221c931603f","shinobi"],"debate-drill-9a562f":["79b5639a562f","shell-survivor"],"debate-handout-4b280f":["49e8584b280f","sovereignoftheskys"],"debate-lesson-339f5f":["7c6e02339f5f","b3313-unabandoned-a2"],"debate-lesson-653e9f":["84bd12653e9f","super-liquid-soccer"],"debate-module-0c429f":["4379050c429f","hanger2"],"debate-practice-d8e0ff":["c69bf9d8e0ff","baldis-basics-remastered"],"debate-quiz-496d2f":["e3cdf9496d2f","strikeforcekitty"],"debate-reading-3f927f":["938c9b3f927f","volleyballchallenge"],"debate-reference-3f809f":["87f3bf3f809f","arceuslegend"],"debate-reference-f7c9df":["20520ef7c9df","amigo-pancho-4"],"debate-worksheet-b09b1f":["445319b09b1f","codercraft"],"debate-worksheet-b34f5f":["a6fc07b34f5f","run"],"debate-worksheet-fb6edf":["fbfabcfb6edf","level-devil"],"decimals-activity-95392f":["1d5fd095392f","inkgame"],"decimals-drill-cd125f":["c92c22cd125f","sonic2scorerush"],"decimals-examples-3c4d7f":["6d9b3f3c4d7f","gorescript-classic"],"decimals-examples-609b7f":["56c9a6609b7f","super-drome-bugs"],"decimals-practice-6b24ef":["57bfe76b24ef","backrooms-2d"],"decimals-project-d13c4f":["8c2c2cd13c4f","crazy-cars"],"decimals-quiz-3500df":["ee5a6e3500df","blacksmith-lab"],"decimals-reading-33b52f":["cdaf1c33b52f","bio-evil-4"],"decimals-reading-7762af":["f1f9967762af","car-king-arena"],"decimals-reading-a18c6f":["38fe37a18c6f","tecmo-bowl"],"decimals-reading-df696f":["236f2adf696f","game-and-watch-collection"],"decimals-reference-8cd30f":["effa8a8cd30f","block-the-pig"],"decimals-reference-fc31cf":["97e956fc31cf","hollow-knight"],"decimals-review-4d41ff":["52eb244d41ff","throw-a-potato-again"],"decimals-review-7a8bff":["f8b2e47a8bff","basketball-legends"],"decimals-slides-2c3cbf":["3f633e2c3cbf","btd6-scratch"],"decimals-worksheet-241b0f":["5c1a92241b0f","agar"],"decimals-worksheet-4dfd8f":["8485cc4dfd8f","ben-10-alien-force"],"decimals-worksheet-aaa54f":["3ce040aaa54f","ace-combat-3"],"drama-examples-73ec5f":["6f3f3073ec5f","earthworm-jim-2"],"drama-examples-f8fd9f":["8e476ef8fd9f","airline-tycoon-idle"],"drama-lab-53caff":["1ee23153caff","bubble-tanks"],"drama-lab-5c853f":["c94a755c853f","karlson"],"drama-lesson-0a9daf":["cfaa3f0a9daf","cover-orange-2"],"drama-lesson-bd6e6f":["25a505bd6e6f","jumping-shell"],"drama-module-b19aef":["9f37bbb19aef","redball3"],"drama-notes-8f6fdf":["42b1b98f6fdf","subway-surfers-zurich"],"drama-notes-c9729f":["33b720c9729f","bubble-tanks-2"],"drama-practice-a9748f":["07a4dba9748f","gobble"],"drama-practice-b68b0f":["0e4d10b68b0f","1-on-1-soccer"],"drama-reading-6ccf0f":["392a9b6ccf0f","civiballs"],"drama-reading-c682cf":["2c1838c682cf","sniper-v2"],"drama-reading-c8538f":["9f15cbc8538f","solar-sandbox"],"drama-recap-4e9fcf":["b82eed4e9fcf","tetris"],"drama-reference-49d7ef":["bd051349d7ef","sonicinsmw"],"drama-review-fa6edf":["4b5932fa6edf","drivemad"],"drama-slides-c9831f":["efa437c9831f","blightborne"],"drama-summary-3b47bf":["2d40163b47bf","castlevania"],"drama-summary-aede7f":["d56c76aede7f","beamrider"],"drama-worksheet-5595ef":["507a775595ef","btd2"],"ecology-drill-b66f23":["76106db66f23","reach-the-core"],"ecology-examples-484f03":["5f03fd484f03","strike-force-heroes"],"ecology-examples-7dc503":["21b2c27dc503","big-time-butter-baron"],"ecology-handout-19f943":["45dfd019f943","papas-wingeria"],"ecology-handout-21e703":["dff57921e703","earth-taken-2"],"ecology-handout-9c9883":["2dddd39c9883","secret-of-mana"],"ecology-lesson-810293":["1a782d810293","binding-of-isaac-demo"],"ecology-module-d42053":["72d67bd42053","shift-2"],"ecology-notes-d4cbc3":["2ab301d4cbc3","class-of-09"],"ecology-practice-a0b6b3":["cad1e9a0b6b3","sushi-cat"],"ecology-practice-b85873":["90bcbfb85873","creeper-world-2"],"ecology-reading-cdfd33":["f1cdf6cdfd33","kanyezone"],"ecology-recap-304ef3":["fd57ea304ef3","yohoho"],"ecology-recap-b69ff3":["6f6dd6b69ff3","awesome-planes"],"ecology-review-c3f943":["01bd53c3f943","escalating-duel"],"ecology-slides-b90b83":["2dcd24b90b83","bloons-player-pack-4"],"ecology-unit-10b623":["4e4d0c10b623","tasty-planet"],"ecology-worksheet-dc8253":["d4d4d1dc8253","advance-wars-2"],"economics-activity-313db6":["8516dc313db6","clu-clu-land"],"economics-drill-f24e26":["5fcd60f24e26","bloons-2"],"economics-examples-0be346":["e213690be346","riddle-transfer-2"],"economics-examples-2f4f06":["ce02b72f4f06","zombieexploder"],"economics-guide-86e3f6":["55591886e3f6","bloons-player-pack-5"],"economics-handout-bc4f86":["118ab7bc4f86","sega2gg"],"economics-handout-ddf906":["1e550dddf906","checkers"],"economics-lesson-3cfd16":["e8249a3cfd16","iron-snout"],"economics-lesson-8cf0d6":["926c778cf0d6","theclassroom"],"economics-module-28edd6":["d17a0428edd6","avalanche"],"economics-project-574316":["9f2c09574316","chrono-trigger"],"economics-project-7ff596":["921b537ff596","strike-force-heroes-3"],"economics-quiz-5ac9a6":["b25c455ac9a6","bank-robbery-2"],"economics-recap-1329b6":["694ffa1329b6","brawl-simulator-3d"],"economics-reference-6b8a16":["e0dc046b8a16","slither-io"],"economics-review-df1186":["95dc0edf1186","clear-vision-3"],"economics-unit-a0ce66":["7ba4e9a0ce66","stickman-fighter"],"economics-unit-ee9166":["af0517ee9166","side-pocket"],"economics-worksheet-887316":["1673e0887316","star-fox"],"english-examples-f9eb37":["391ea7f9eb37","hauntedschool"],"english-guide-88cbe7":["e6848088cbe7","golfbattle"],"english-guide-bf05e7":["78b9fdbf05e7","sonic-3-and-knuckles"],"english-handout-08dd37":["6b5d0008dd37","assessment-examination"],"english-handout-7d2037":["c3954e7d2037","super-smash-bros"],"english-lab-6cc957":["24d9ba6cc957","endless-war-4"],"english-lab-b77017":["21bfe9b77017","bmx2"],"english-practice-878227":["4c25c4878227","super-mario-63"],"english-project-84ae47":["91ced784ae47","fancypantsadventure2"],"english-quiz-c5a497":["fbebadc5a497","bouncemasters"],"english-quiz-d9ee57":["86d4d0d9ee57","swords-and-sandals-2"],"english-reading-5418a7":["eaf3b65418a7","arewethereyet"],"english-reference-f0eac7":["0464eef0eac7","icy-purple-head"],"english-review-bbd9b7":["616c28bbd9b7","akoopas-revenge-2"],"english-unit-9ab757":["3014889ab757","yumenikki"],"english-worksheet-561bc7":["fc6d6f561bc7","brotatoAPNG"],"ethics-guide-91d7c2":["947f5d91d7c2","slope-3"],"ethics-guide-de1e82":["000582de1e82","bonkers"],"ethics-guide-efd302":["1e323cefd302","slope-plus"],"ethics-handout-a10d12":["90bed2a10d12","papas-pancakeria"],"ethics-handout-b9db52":["f51766b9db52","T^3sahurobby"],"ethics-lab-830d32":["7f718f830d32","bakonmaydie"],"ethics-lesson-eafce2":["aed9bfeafce2","simpsons-arcade"],"ethics-module-5be2a2":["26fe705be2a2","subway-surfers-mexico"],"ethics-module-8d5a22":["3eff6a8d5a22","boxing-random"],"ethics-practice-7d65c2":["3324df7d65c2","snail-bob-2"],"ethics-project-2f6662":["9a429e2f6662","chickenwar"],"ethics-quiz-ad0cf2":["798417ad0cf2","ghost-trick"],"ethics-review-b2dcd2":["e42510b2dcd2","advance-wars"],"ethics-summary-15ccf2":["acc98b15ccf2","sky-race-3d"],"ethics-summary-a613f2":["a8a374a613f2","amigo-pancho"],"ethics-summary-eb90f2":["fe194feb90f2","line-rider"],"ethics-unit-8a74f2":["31c0538a74f2","sereni-trove"],"finance-activity-105001":["1b72d7105001","indian-truck-simulator"],"finance-guide-cbffc1":["070c38cbffc1","ben-10-protector-of-earth"],"finance-handout-4b6e11":["589ed44b6e11","elasticface"],"finance-lab-147371":["c63778147371","star-fox-64"],"finance-module-6ba7e1":["61e3ef6ba7e1","learn-to-fly-idle"],"finance-quiz-93d031":["2ff5c993d031","Dogeminer2"],"finance-reference-c12361":["a18520c12361","TAPA"],"finance-review-07c551":["a21d5207c551","sonic-2-mobile"],"fractions-activity-66a22e":["46b0df66a22e","snow-bros"],"fractions-activity-a20cae":["0ed815a20cae","blocky-snakes"],"fractions-guide-65882e":["7f3eaf65882e","riddleschool"],"fractions-handout-d8617e":["d0b7c9d8617e","bad-time-simulator"],"fractions-lab-08825e":["1cfbb508825e","takeover"],"fractions-lesson-286dce":["fd0b55286dce","shred-mill"],"fractions-module-59c44e":["bafb3f59c44e","vex7"],"fractions-module-6ab38e":["4c76986ab38e","bleach-vs-naruto"],"fractions-module-93744e":["891d5693744e","helix-jump"],"fractions-notes-0251be":["34c5050251be","kirby-soft-and-wet"],"fractions-notes-4d1fbe":["8891f84d1fbe","state-io"],"fractions-notes-8fc3fe":["0b943d8fc3fe","swordfight"],"fractions-notes-f5a4fe":["59aee7f5a4fe","tank-pixel"],"fractions-practice-981aae":["85ea9c981aae","shift-at-midnight"],"fractions-project-0db30e":["c017220db30e","captain-lang"],"fractions-quiz-105b5e":["97dabc105b5e","sort-the-court"],"fractions-recap-b64cae":["8a60e3b64cae","konkr-io"],"fractions-recap-c1136e":["1ef736c1136e","sift-heads-cartels-act-3"],"fractions-review-eed67e":["6866beeed67e","crazy-crash-landing"],"fractions-review-ef3bfe":["7338a1ef3bfe","fnaf2"],"fractions-summary-189c5e":["424726189c5e","luckyblockobby"],"fractions-summary-a9b89e":["cfcb62a9b89e","adatewithdeath"],"fractions-summary-c8315e":["8beee0c8315e","jailbreakobby"],"fractions-worksheet-63e48e":["01dadf63e48e","haroldsbadday"],"french-drill-9d4b29":["5244049d4b29","zombie-derby-2"],"french-examples-ee4ac9":["a823f5ee4ac9","stick-war-2"],"french-guide-1be039":["3d9d841be039","apesvshelium"],"french-guide-a75939":["45899aa75939","zombotron"],"french-lesson-56b4d9":["debc1156b4d9","get-on-top"],"french-lesson-a59559":["7c8f69a59559","sm64land"],"french-project-2de499":["cd927c2de499","vex"],"french-quiz-59cee9":["de714759cee9","awesome-tanks"],"french-reading-65a679":["b128d465a679","cookieclicker"],"french-reading-9c7fb9":["3e35819c7fb9","angry-birds"],"french-review-bd8e49":["3c7568bd8e49","going-balls"],"french-slides-0b99c9":["5fdd0d0b99c9","chibi-knight"],"french-slides-186049":["078a1a186049","speed-stars"],"french-summary-cf3a29":["73d59ccf3a29","banjo-tooie"],"french-unit-5d2369":["a27e235d2369","vex4"],"genetics-examples-4b6584":["7e9f5d4b6584","gunblood"],"genetics-examples-b433c4":["6afc15b433c4","digtochina"],"genetics-examples-da3204":["f4de35da3204","asteroids"],"genetics-guide-692634":["d3830b692634","alienhominidgba"],"genetics-guide-bb95b4":["4d84e4bb95b4","retrobowl"],"genetics-lab-0c7ea4":["257ba10c7ea4","sprinter"],"genetics-lesson-1dc294":["424db51dc294","learn-to-fly-3"],"genetics-lesson-c12a14":["6f2fcfc12a14","clash-n-slash"],"genetics-project-9a8354":["74d18e9a8354","superhot"],"genetics-reading-8717b4":["ca0c6e8717b4","clear-vision"],"genetics-recap-671eb4":["a91209671eb4","slowroads"],"genetics-recap-c11f34":["164336c11f34","solar-smash"],"genetics-slides-298944":["4b534b298944","bubble-tanks-arenas"],"genetics-slides-846c84":["d9087a846c84","shc1"],"genetics-summary-726224":["a0836f726224","getyoked"],"genetics-summary-9651e4":["e988899651e4","sonic-cd"],"genetics-unit-7c90e4":["48c8ad7c90e4","shadow-courier"],"genetics-worksheet-eb8a94":["114ae6eb8a94","into-space"],"geography-activity-4610e6":["5ac2244610e6","shopping-cart-hero"],"geography-activity-a29366":["24a6bca29366","mutilateadoll"],"geography-activity-e1c126":["a846b6e1c126","survival-race-v2"],"geography-drill-990556":["77a104990556","factoryballs2"],"geography-drill-d4d896":["298489d4d896","the-re-up"],"geography-examples-e65c36":["3696c5e65c36","bcadventure"],"geography-guide-799ce6":["f50c0a799ce6","streetfighter2hfarcade"],"geography-guide-e60ce6":["26e901e60ce6","gunsmoke"],"geography-lab-c12816":["0b8c62c12816","super-mario-bros-3"],"geography-lesson-362206":["abd2a1362206","interactive-buddy"],"geography-lesson-66b0c6":["86735b66b0c6","edys-car-simulator"],"geography-lesson-b89686":["514ca1b89686","effing-machines"],"geography-notes-7918f6":["f3a0a07918f6","skyriders"],"geography-practice-2072e6":["ad57422072e6","burrito-bison"],"geography-practice-e5a666":["8ba29fe5a666","blockpost"],"geography-project-6c66c6":["f80d996c66c6","iq-ball"],"geography-quiz-6e3f16":["1acd456e3f16","sniper-shot"],"geography-recap-5e1826":["8aedbd5e1826","sonic-revert"],"geography-recap-a14626":["174892a14626","side-effects"],"geography-reference-3aa6c6":["5105743aa6c6","alien-transporter"],"geography-review-110db6":["67f600110db6","clear-vision-5"],"geography-review-7510b6":["8651017510b6","bomberman-2"],"geography-slides-09be76":["03365b09be76","achievement-unlocked-3"],"geography-worksheet-d1c806":["c990add1c806","egg"],"geology-activity-62eb85":["02202f62eb85","summer-rider-3d"],"geology-activity-fe4705":["8bf729fe4705","strike-force-heroes-2"],"geology-drill-7765b5":["19b9807765b5","jetrush"],"geology-examples-775515":["dae7a4775515","cover-orange-journey-knights"],"geology-guide-3b0785":["15ddf43b0785","penalty-kick"],"geology-handout-b12f95":["cf8f01b12f95","bow-masters"],"geology-lab-76c8f5":["5740d376c8f5","ben-10-galactic-racing"],"geology-lesson-8bd1e5":["25d1ae8bd1e5","amidst-the-sky"],"geology-module-5625a5":["b5f4cb5625a5","slot-or-not"],"geology-notes-b6d195":["307e3db6d195","hellron"],"geology-practice-855145":["bb008f855145","enduro"],"geology-project-6328e5":["590cdb6328e5","celeste"],"geology-quiz-224e75":["8750ca224e75","cartoon-network-table-tennis-ultimate-tournament"],"geology-reading-19bd45":["8a831619bd45","vex5"],"geology-reading-dd4545":["3421afdd4545","push-your-luck"],"geology-recap-543705":["136f75543705","waterworks"],"geology-recap-7e2145":["5ace7a7e2145","riddle-school"],"geology-review-ea4555":["029463ea4555","silk-melody"],"geometry-activity-0dbe21":["01ba490dbe21","snowball-io"],"geometry-activity-4af2e1":["168e2e4af2e1","dokidoki"],"geometry-activity-5a4421":["c9b2a65a4421","streetfighter2arcade"],"geometry-drill-6c5051":["29a37d6c5051","mr-mine"],"geometry-handout-52a971":["fd099852a971","cluster-rush"],"geometry-lesson-17a481":["fab5d617a481","codename-gordon"],"geometry-module-dba3c1":["8db882dba3c1","stickman-battle"],"geometry-notes-164bb1":["21bfd3164bb1","sonic-advance-3"],"geometry-project-363e01":["c9aff9363e01","basketballstars"],"geometry-project-486a01":["a76735486a01","zombieroad"],"geometry-project-9645c1":["823bba9645c1","effing-worms"],"geometry-project-ed7a41":["186648ed7a41","subway-surfers-berlin"],"geometry-quiz-303091":["916f8f303091","just-hit-the-button"],"geometry-reading-ca0561":["f4cd46ca0561","happyroom"],"geometry-recap-4c6ee1":["8044b74c6ee1","soccerbros"],"geometry-recap-ce97a1":["5dd592ce97a1","cavestory"],"geometry-review-baeab1":["141aa8baeab1","cloverpit"],"geometry-summary-ca4851":["b463edca4851","crazy-cattle-3d"],"geometry-unit-415e51":["81805f415e51","retro-bowl"],"geometry-worksheet-1dfc81":["17d52a1dfc81","icefishing"],"geometry-worksheet-5cf681":["56f1865cf681","sonic-and-knuckles"],"grammar-activity-a06228":["89eb2ba06228","apple-shooter"],"grammar-examples-03c578":["52c66803c578","slice-it-all"],"grammar-module-79aa08":["487cb679aa08","getaway-shootout"],"grammar-practice-45a428":["129f6845a428","Vex"],"grammar-project-dd0e48":["1688d1dd0e48","batter-up"],"grammar-reading-a132e8":["ba8bf2a132e8","space-waves"],"grammar-review-9130f8":["68c33f9130f8","adventneon"],"grammar-slides-a14d78":["66109ca14d78","apple-worm"],"grammar-slides-fc75f8":["f07e45fc75f8","n-gon"],"grammar-summary-220698":["e1821f220698","flappy-bird"],"grammar-worksheet-9a5c08":["2945e29a5c08","upgrade-complete-2"],"health-activity-9207bd":["b443a09207bd","wariowareinc"],"health-drill-30f7ed":["ff858d30f7ed","block-blast"],"health-drill-61beed":["6df97761beed","sonic-the-hedgehog"],"health-drill-76242d":["61c36976242d","insomniary"],"health-examples-7f544d":["451df97f544d","stick-slasher"],"health-examples-a4e74d":["21ed58a4e74d","uno"],"health-examples-cda70d":["4c0c75cda70d","archery-world-tour"],"health-handout-f8484d":["972169f8484d","tetris-attack"],"health-lab-21162d":["ba9ddb21162d","slope"],"health-lesson-634a9d":["1466ed634a9d","sonic-spinball"],"health-module-84335d":["c67dbd84335d","ace-gangster-taxi"],"health-notes-7c36cd":["de94687c36cd","telephone-trouble"],"health-practice-57e53d":["3cd8b157e53d","drift-boss"],"health-practice-7b9e7d":["cf50b67b9e7d","effing-hail"],"health-reference-c04c5d":["050317c04c5d","streetfighter2cearcade"],"health-summary-810e6d":["259934810e6d","Dogeminer1"],"health-unit-83256d":["7274f883256d","blastronaut"],"health-unit-c430ed":["53a33ac430ed","strikeforce-kitty-last-stand"],"health-worksheet-93501d":["05304d93501d","fuchsiax"],"history-drill-83cb15":["c5742783cb15","learn-to-fly-2"],"history-examples-63ed35":["9bdb0d63ed35","factory-balls"],"history-examples-957775":["1c6435957775","bounce-back"],"history-guide-3868e5":["f0da973868e5","basketball-legends-2020"],"history-lab-9af215":["f78a889af215","tungbaldibasics"],"history-lab-d15615":["1761d9d15615","steal-a-brainrot"],"history-lesson-0f8bc5":["88827b0f8bc5","bottlejump3d"],"history-lesson-844345":["7ea150844345","undead-corridor"],"history-lesson-b16045":["374888b16045","bloxorz"],"history-module-01c585":["7ffcae01c585","excitebike64"],"history-notes-75fff5":["c5827275fff5","idlefootballmanager"],"history-notes-91de35":["71513691de35","little-alchemy-2"],"history-notes-df8bf5":["d15156df8bf5","stickmerge"],"history-quiz-03d295":["87da0403d295","chess"],"history-quiz-eeca95":["bee358eeca95","special-mission"],"history-recap-d8ab65":["4aee90d8ab65","youarelucky"],"history-reference-b6a345":["acbcefb6a345","alien-hominid"],"history-review-7256b5":["3704ff7256b5","sandboxcity"],"history-slides-3d1cb5":["07ab103d1cb5","skinwalker"],"history-unit-3c1615":["bee8923c1615","scary-shawarma"],"history-unit-ca6a55":["bccb25ca6a55","chaos-faction-2"],"journalism-drill-3ff6fe":["1c83ce3ff6fe","sift-heads-cartels-act-2"],"journalism-examples-17675e":["acccce17675e","rebuild2"],"journalism-examples-1b131e":["12bdcc1b131e","angry-birds-slingshot-frenzy"],"journalism-examples-c9ab5e":["f06924c9ab5e","subway-surfers-san-francisco"],"journalism-handout-dca0de":["0cba9edca0de","backyardsoccer"],"journalism-module-9b98ae":["1232979b98ae","castlevania-bloodlines"],"journalism-module-b66fae":["e5c9b2b66fae","big-flappy-tower-tiny-square"],"journalism-practice-98db4e":["7ae89598db4e","bubble-tanks-tower-defense"],"journalism-quiz-1fb0be":["51a1e21fb0be","raze2"],"journalism-quiz-6cc8be":["bc53c96cc8be","dayintheoffice"],"journalism-reading-56408e":["ee294856408e","defendyourcastle"],"journalism-reading-56a4ce":["550fcf56a4ce","eagle-ride"],"journalism-reading-924b8e":["ccb37a924b8e","gunspin"],"journalism-reading-a5880e":["656b96a5880e","sonichellfiresaga"],"journalism-recap-14d50e":["377fa614d50e","bad-bodyguards"],"journalism-reference-7dae2e":["0f876d7dae2e","solitaire"],"journalism-reference-ac226e":["1be93aac226e","balantro"],"journalism-summary-bd04be":["3e9c78bd04be","armor-mayhem-2"],"journalism-unit-1ca4be":["eb60a41ca4be","IME"],"journalism-worksheet-604dee":["b87713604dee","Escaperoad"],"journalism-worksheet-9bd9ee":["e94add9bd9ee","obbyforbrainrot"],"literature-activity-6cb329":["43036a6cb329","baby-kaizo-world"],"literature-activity-d4cbe9":["0d8870d4cbe9","Bitcoin"],"literature-examples-8ec879":["aa177c8ec879","space-invaders"],"literature-handout-3ead39":["310f553ead39","akoopas-revenge"],"literature-handout-e6e479":["3c2136e6e479","raze3"],"literature-quiz-2a5459":["46757e2a5459","tag"],"literature-quiz-4df459":["8aab134df459","acecombat3"],"literature-recap-005f29":["394fd3005f29","slime-laboratory"],"literature-reference-189f49":["7ab9a9189f49","link-to-the-past"],"literature-review-a0dfb9":["60f7a3a0dfb9","pac-man"],"literature-slides-feb179":["dd272efeb179","strikeforce-kitty-2"],"literature-unit-a49859":["06173da49859","beach-boxing-simulator"],"logic-activity-b19c00":["7078e8b19c00","scary-teacher-3d"],"logic-drill-eaaa70":["fbafd4eaaa70","fnaf3"],"logic-handout-751490":["af8b8b751490","happy-wheels"],"logic-handout-f55e50":["c293c7f55e50","rebuild"],"logic-handout-fffe50":["a51a59fffe50","bubsy"],"logic-lab-eeb2b0":["818ec0eeb2b0","infinite-craft"],"logic-lesson-2b3760":["ba275d2b3760","papas-taco-mia"],"logic-lesson-a19420":["135a4da19420","bridge-race"],"logic-notes-d57e90":["c49052d57e90","cellar-door"],"logic-practice-ff5f80":["4f2d06ff5f80","binding-of-isaac-wrath-of-the-lamb"],"logic-project-337920":["7520b4337920","bloons-player-pack-3"],"logic-project-7b68a0":["a107cb7b68a0","deepersleep"],"logic-project-c7fee0":["daff2bc7fee0","six-ways-to-die"],"logic-reading-2cc1c0":["3cb5b82cc1c0","1v1-lol"],"logic-recap-f63e40":["9c0e54f63e40","granny"],"logic-summary-68acb0":["dbd72e68acb0","kitten-cannon"],"logic-summary-de2430":["cfead7de2430","bad-ice-cream-2"],"logic-summary-f190b0":["caf469f190b0","vvvvvv"],"logic-unit-890d30":["2f214b890d30","boba-simulator"],"logic-worksheet-1184e0":["746b3f1184e0","btts2"],"meteorology-activity-0e6086":["2bbfcd0e6086","bloons-player-pack-1"],"meteorology-activity-676006":["582da5676006","backrooms"],"meteorology-drill-0b2676":["04f6e90b2676","super-kid-adventure"],"meteorology-drill-253ef6":["7f8299253ef6","sas-zombie-assault-2"],"meteorology-drill-4c1236":["46fae34c1236","sportsheads-icehockey"],"meteorology-examples-2a5516":["073d9d2a5516","space-wars-battleground"],"meteorology-examples-41e0d6":["39ac3e41e0d6","blazedrifter"],"meteorology-examples-b94856":["8be418b94856","pou"],"meteorology-examples-ce9816":["db69d2ce9816","cover-orange"],"meteorology-lab-3e01b6":["1849b33e01b6","battlezone"],"meteorology-lab-881ef6":["a7d301881ef6","storm-the-house"],"meteorology-lesson-5f4126":["0d54b25f4126","raftwars2"],"meteorology-module-8931e6":["d4f0d68931e6","curve-ball"],"meteorology-notes-14ca56":["34147e14ca56","sonic-advance-2"],"meteorology-project-1be626":["068c8f1be626","bulletforce"],"meteorology-project-5352a6":["a0b3d65352a6","sandboxels"],"meteorology-recap-183706":["164d67183706","sugar-sugar"],"meteorology-reference-5a9466":["0e2ae65a9466","skywire"],"meteorology-review-50f0d6":["0f270550f0d6","sonny-2"],"meteorology-review-948296":["15a98c948296","chickencs"],"meteorology-review-e81e16":["f0c1b0e81e16","skong"],"meteorology-slides-73e456":["9de6bf73e456","bloodvox"],"meteorology-unit-1eb8f6":["7acd521eb8f6","fallout"],"meteorology-worksheet-578ce6":["68e195578ce6","angry-birds-showdown"],"meteorology-worksheet-c109e6":["a2f0fbc109e6","banjo-kazooie"],"music-activity-09bb3b":["dc117809bb3b","TAPA2"],"music-activity-ead9bb":["1e8920ead9bb","agario-lite"],"music-drill-a5e56b":["0c12b7a5e56b","gunnight"],"music-drill-af572b":["1e786daf572b","big-shot-boxing"],"music-examples-3f020b":["c480623f020b","amigo-pancho-3"],"music-examples-80ae4b":["8e533d80ae4b","baldis-fun-new-school-ultimate"],"music-guide-b9cabb":["bcc7feb9cabb","streetfighter1arcade"],"music-handout-29a48b":["b4e38029a48b","crash-bandicoot"],"music-handout-59aa8b":["627b1459aa8b","achievement-unlocked"],"music-lab-3ddc2b":["e34ee23ddc2b","golden-sun"],"music-module-017f5b":["3107d3017f5b","eaglercraft-odd-future"],"music-module-d6935b":["7f7c17d6935b","cover-orange-journey-space"],"music-notes-8f560b":["cfbba18f560b","stickman-hook"],"music-practice-6761fb":["0a4daa6761fb","skibidi-in-the-backrooms"],"music-project-09a75b":["f4edc809a75b","switchblade"],"music-recap-189ebb":["fcbc25189ebb","achievement-unlocked-2"],"music-recap-4dd8fb":["50f6ba4dd8fb","gun-mayhem-2"],"music-recap-7429bb":["8cef307429bb","bananasimulator"],"music-review-d8860b":["1fe0ecd8860b","blackjack"],"music-slides-e4bccb":["120266e4bccb","subway-surfers-monaco"],"music-summary-d860ab":["601f7ad860ab","awesome-pirates"],"music-worksheet-d7ee5b":["5bf775d7ee5b","skywire-2"],"optics-guide-f8fd0a":["178c01f8fd0a","loz1"],"optics-handout-8d9d5a":["0774808d9d5a","glover"],"optics-handout-def69a":["47c95adef69a","rise-higher"],"optics-lab-79027a":["18772079027a","decision"],"optics-lab-d3673a":["25d733d3673a","bloodmoney"],"optics-lesson-ab036a":["9809d8ab036a","helpnobrakes"],"optics-lesson-e6292a":["5b102ae6292a","blobs-story-2"],"optics-notes-da501a":["74a6ccda501a","MotoX3m"],"optics-practice-054a0a":["c05dd6054a0a","evolution"],"optics-project-ae37ea":["996e2aae37ea","shrek-2"],"optics-project-effaea":["74c26eeffaea","ballz"],"optics-quiz-fed87a":["b204cffed87a","ben10-ultimate-alien"],"optics-recap-8d9e0a":["c3ea038d9e0a","vex2"],"optics-review-06d31a":["25746006d31a","bearbarians"],"optics-slides-2c475a":["e57b7c2c475a","soccer-random"],"optics-summary-022aba":["ea43ba022aba","wariowarediy"],"optics-summary-61803a":["4c769661803a","bob-the-robber-2"],"philosophy-activity-43138d":["4530e243138d","subway-surfers-london"],"philosophy-activity-fb9fcd":["65ed43fb9fcd","aquaparkio"],"philosophy-drill-93e2bd":["38c3ea93e2bd","digdug"],"philosophy-examples-19115d":["d6d68519115d","ninjaobby"],"philosophy-guide-2796cd":["6ac31c2796cd","orbit-kick"],"philosophy-guide-8169cd":["fde6ec8169cd","castaway"],"philosophy-handout-08d25d":["7433d108d25d","skibidi-shooter"],"philosophy-handout-5cc3dd":["eee8815cc3dd","AOC"],"philosophy-lab-81d2bd":["ffe06a81d2bd","scrapyard-dog"],"philosophy-lab-9cfebd":["cbbcd59cfebd","stick-merge"],"philosophy-lab-e34d3d":["577171e34d3d","timeshooter3"],"philosophy-module-3097ed":["2ad9b83097ed","arenaking"],"philosophy-module-8fceed":["9743e18fceed","loderunner"],"philosophy-notes-74fb9d":["91eb4a74fb9d","riddle-school-2"],"philosophy-notes-8f4a5d":["665c188f4a5d","duck-life"],"philosophy-notes-f3c39d":["de7b9ef3c39d","car-destruction-king"],"philosophy-practice-e6f28d":["ff13e5e6f28d","achilles-2"],"philosophy-project-4547ad":["9592d04547ad","snowroad"],"philosophy-quiz-6d71bd":["613cec6d71bd","sonic-1-mobile"],"philosophy-quiz-ae493d":["0c8254ae493d","subway-surfers-havana"],"philosophy-recap-b94d4d":["64beebb94d4d","intrusion"],"philosophy-reference-a2bfed":["99cc5ba2bfed","amigopancho7"],"philosophy-slides-12f01d":["6f151912f01d","shred-sauce"],"philosophy-unit-70493d":["b8995370493d","raze"],"philosophy-unit-ae087d":["00ef2dae087d","vex3"],"physics-activity-2b66a4":["0684e82b66a4","temple-run-2"],"physics-handout-7303b4":["082f537303b4","offline-paradise"],"physics-handout-aafdb4":["17f41faafdb4","badbodyguard"],"physics-handout-bfc074":["16e795bfc074","table-tennis-world-tour"],"physics-lab-679bd4":["28a9b7679bd4","geometryvibes"],"physics-module-079e04":["5615bb079e04","riddle-school-5"],"physics-module-a1a5c4":["13690ca1a5c4","dr-does-chemistry-quiz"],"physics-notes-6ba374":["6fb8f16ba374","riddle-school-3"],"physics-notes-70b4b4":["fc22d170b4b4","a-date-with-death"],"physics-notes-b816f4":["5611aeb816f4","silhouette-showdown"],"physics-quiz-a78314":["89c137a78314","hei$t"],"physics-reference-29a0c4":["245be929a0c4","abandoned-3"],"physics-review-85d134":["e8d28f85d134","gunknight"],"physics-review-c82674":["186cd0c82674","spewer"],"physics-slides-c926f4":["e6ac1cc926f4","redball2"],"physics-slides-e84934":["d00eb8e84934","DBS"],"physics-summary-c44494":["ae21ffc44494","eggy"],"physics-unit-0a1494":["20b1a30a1494","chicken-scream"],"physics-unit-351294":["01ff2d351294","castlevania-harmony-of-dissonance"],"physics-unit-794854":["b6588a794854","sands-of-the-coliseum"],"poetry-activity-088fbe":["5304e8088fbe","decision2"],"poetry-drill-f2e5ee":["c30a2bf2e5ee","cod4"],"poetry-handout-31a14e":["60594f31a14e","snail-bob-4"],"poetry-module-4e89de":["17d8ad4e89de","hardware-tycoon"],"poetry-notes-96a10e":["7442d896a10e","bomberman"],"poetry-notes-e7ba4e":["f884a3e7ba4e","stick-war"],"poetry-project-0eb05e":["c36d990eb05e","crazy-penguin-catapult"],"poetry-recap-887bfe":["3e4dc5887bfe","stealth-master"],"poetry-reference-bb9c9e":["d8fc45bb9c9e","zrist"],"poetry-reference-d895de":["88da16d895de","idle-dice"],"poetry-unit-0bf8ae":["3f71cf0bf8ae","subway-surfers-houston"],"poetry-worksheet-6ec89e":["f537276ec89e","earn-to-die-2"],"psychology-activity-1f9903":["ab4aad1f9903","super-fighters"],"psychology-activity-3b8d43":["d7ec7f3b8d43","abandoned"],"psychology-activity-518b43":["e3ac90518b43","eaglercraft-wasm"],"psychology-drill-c12a33":["4dfb6cc12a33","geometry-dash-lite"],"psychology-lab-d445f3":["ae1a7cd445f3","feedingablackhole"],"psychology-lesson-13b0e3":["69bb2913b0e3","car-crash-3"],"psychology-lesson-47cee3":["993ec947cee3","bushido-blade"],"psychology-module-613c23":["1eb213613c23","animalcrossingwildworld"],"psychology-module-ed8d23":["f38b95ed8d23","castle-wars-modern"],"psychology-notes-3b79d3":["65dc883b79d3","9007199254740992"],"psychology-notes-843a53":["d8e32a843a53","table-tanks"],"psychology-practice-6cad83":["7169296cad83","shift"],"psychology-project-81cce3":["a9b05181cce3","strikeforce-kitty"],"psychology-quiz-578233":["d60804578233","sonic-and-the-falling-star"],"psychology-quiz-84cef3":["0c419784cef3","into-space-2"],"psychology-quiz-8a1a73":["30bb0a8a1a73","leader-strike"],"psychology-quiz-ef31f3":["8b9172ef31f3","super-onion-boy-2"],"psychology-reading-880303":["359f53880303","gangsta-bean-2"],"psychology-recap-17b183":["339a2117b183","daddish"],"psychology-reference-75c5a3":["78ad5d75c5a3","ragdoll-drop"],"psychology-slides-559d93":["1920e4559d93","gangster-bros"],"psychology-worksheet-972aa3":["3905f4972aa3","bubble-shooter"],"psychology-worksheet-f170e3":["c3fe17f170e3","fireblob"],"reading-drill-79b19a":["1a2ab179b19a","cover-orange-players-pack-2"],"reading-examples-2f12fa":["354a272f12fa","backyard-baseball-10"],"reading-examples-c6683a":["dff495c6683a","boxing-live-2"],"reading-guide-4a78aa":["d7b5034a78aa","house-of-hazards"],"reading-handout-25057a":["ad932125057a","ahoy-survival"],"reading-lab-f0c35a":["1e5dfaf0c35a","volley-random"],"reading-recap-8cdbaa":["e73ef78cdbaa","sydney-shark"],"reading-reference-6e714a":["2580e26e714a","red-tie-runner"],"reading-review-39147a":["5a18ed39147a","eaglercraft-nebula"],"reading-review-b1027a":["45d41cb1027a","lozminishcap"],"reading-slides-6adbfa":["a84e9e6adbfa","glfighters"],"reading-slides-a8e9ba":["7ef461a8e9ba","stacktris"],"reading-summary-70fd9a":["47edad70fd9a","wordle"],"robotics-activity-651eb7":["ccf0b4651eb7","epic-battle-fantasy-5"],"robotics-activity-912537":["fdfbc5912537","harvest-io"],"robotics-drill-0062a7":["c7c8e20062a7","lemmings"],"robotics-drill-24ff67":["de9d8424ff67","car-drawing"],"robotics-drill-c9f8a7":["961bd9c9f8a7","riddle-transfer"],"robotics-handout-097107":["627fec097107","ballistic"],"robotics-handout-85d8c7":["37102e85d8c7","ricochetkills2"],"robotics-handout-d71f47":["17590bd71f47","dinodudes"],"robotics-lab-c748e7":["91b8e6c748e7","diamondhollow"],"robotics-module-7c9f57":["e0e6b77c9f57","cell-machine"],"robotics-module-c46157":["05512ec46157","sushi-unroll"],"robotics-module-cf9997":["0cc4d5cf9997","george-and-the-printer"],"robotics-project-8ca897":["e2b09e8ca897","rolling-sky"],"robotics-project-ab4c57":["b282a7ab4c57","et-the-extra-terrestrial"],"robotics-reading-873677":["ad9541873677","the-flip-side"],"robotics-reading-d1f8b7":["633de1d1f8b7","bubble-shooter-pirate"],"robotics-review-0bcd07":["4d4aea0bcd07","babeltower"],"robotics-slides-32d787":["08531532d787","hero3flyingrobot"],"robotics-summary-5cc9e7":["6fbaa25cc9e7","cookie clicker"],"robotics-summary-f40227":["fdff91f40227","chuzzle"],"robotics-unit-4cc967":["daea254cc967","a-dance-of-fire-and-ice"],"robotics-unit-b5c567":["6f92b0b5c567","bottle-cracks"],"robotics-worksheet-7f1217":["7390497f1217","capybara-clicker"],"robotics-worksheet-e83e97":["7d315be83e97","amigopancho6"],"robotics-worksheet-ee4497":["b72044ee4497","earth-taken"],"sociology-examples-c0c5d4":["a81fcac0c5d4","duck-life-4"],"sociology-handout-59b0d4":["89a5e559b0d4","saul-goodman-run"],"sociology-lab-03d034":["f8208d03d034","snow-rider"],"sociology-practice-8c9144":["81f5058c9144","jumbo-mario"],"sociology-quiz-ccc634":["e33024ccc634","zombopaclypse2"],"sociology-reading-6c0344":["11a17e6c0344","slide-in-the-woods"],"sociology-recap-6e5604":["038d6a6e5604","sonic1scorerush"],"sociology-reference-7c7d24":["e152e37c7d24","btd4"],"sociology-slides-dc9094":["8bd49ddc9094","age-of-war"],"sociology-summary-154434":["260412154434","baseball"],"sociology-unit-275374":["3cedf2275374","youvs100skibidi"],"sociology-worksheet-386964":["3196ad386964","celeste-mario-dx"],"spanish-activity-d291ba":["692161d291ba","steep-descent"],"spanish-drill-15d96a":["90df6b15d96a","ultrakill"],"spanish-examples-4b358a":["9265774b358a","subway-surfers-miami"],"spanish-examples-53b4ca":["514fd953b4ca","deadzed"],"spanish-guide-a4623a":["19923fa4623a","into-space-3"],"spanish-module-15909a":["5cc47615909a","basketbros"],"spanish-module-1de1da":["4d3c381de1da","good-boy-galaxy"],"spanish-module-4f245a":["881c384f245a","shotout-4"],"spanish-notes-ade4ca":["6d9dc3ade4ca","gangsta-bean"],"spanish-practice-b1017a":["385d30b1017a","boxhead-nightmare"],"spanish-project-9ab4da":["50e2a49ab4da","webfishing"],"spanish-project-fe98da":["3dc6a9fe98da","core-ball"],"spanish-quiz-9b6c6a":["2622fe9b6c6a","boxhead-2play-rooms"],"spanish-reading-e39dba":["3e4c8ce39dba","ASRP"],"spanish-recap-c0e9fa":["54c89cc0e9fa","sonicclassics"],"spanish-reference-c7a21a":["6810b6c7a21a","burgertime"],"spanish-reference-cd38da":["83e848cd38da","hextris"],"spanish-slides-a7bc0a":["5c72e5a7bc0a","endless-war-5"],"spanish-summary-a1772a":["22d971a1772a","vex6"],"spanish-unit-0b1b6a":["fce4350b1b6a","ace-combat-2"],"spanish-unit-1b26ea":["b2c75b1b26ea","clear-vision-4"],"spanish-worksheet-21c31a":["e1b86e21c31a","crystal-castles"],"spelling-activity-911ced":["6ff485911ced","santa-run"],"spelling-examples-1640fd":["958c6f1640fd","tombofthemask"],"spelling-examples-433c3d":["c0275f433c3d","cover-orange-journey-pirates"],"spelling-guide-205f2d":["cd6869205f2d","temple-of-boom"],"spelling-guide-38466d":["d1b97a38466d","polytrack"],"spelling-guide-d23cad":["95b11bd23cad","evil-glitch"],"spelling-handout-7167fd":["c34d7c7167fd","cheese-chompers-3d"],"spelling-handout-b5dc3d":["ad7c01b5dc3d","baldis-basics"],"spelling-lab-3f4a5d":["0c11573f4a5d","duck-life-2"],"spelling-lab-81f7dd":["b7614581f7dd","redball"],"spelling-module-01378d":["38bbc501378d","contra"],"spelling-module-08170d":["2cc1a108170d","alien-sky-invasion"],"spelling-module-3289cd":["d0f6c43289cd","spelunky-classic-hd"],"spelling-module-5bb0cd":["d6a0105bb0cd","balatro"],"spelling-module-8dfb8d":["056d328dfb8d","super-mario-crossover"],"spelling-notes-02b27d":["90b3e402b27d","ragdoll-archers"],"spelling-practice-37156d":["166d4e37156d","subway-surfers-buenosaires"],"spelling-project-3b254d":["31f44e3b254d","crunchball-3000"],"spelling-recap-0e13ad":["db060b0e13ad","final-earth-2"],"spelling-recap-8f646d":["86bfe68f646d","sea-mongrel"],"spelling-review-b13ffd":["b1c1c8b13ffd","super-dark-deception"],"spelling-review-c549fd":["20cd5dc549fd","akumanor-gaiden"],"spelling-slides-847bfd":["966666847bfd","bob-the-robber"],"spelling-summary-382a1d":["695907382a1d","shift3"],"spelling-summary-b3ac9d":["c99078b3ac9d","circloo-2"],"spelling-unit-b0c9dd":["1fa064b0c9dd","ahoysurvival"],"statistics-activity-33e170":["8a82d733e170","cactus-mccoy"],"statistics-activity-e7b230":["fe9f1fe7b230","sonic-the-hedgehog-2"],"statistics-examples-a9f040":["54aca3a9f040","silk"],"statistics-lesson-174410":["7341fe174410","17-and-0"],"statistics-module-81ab50":["58bc4a81ab50","arsonate"],"statistics-practice-e6a430":["801a56e6a430","streets-of-rage"],"statistics-project-a21d10":["f34639a21d10","streets-of-rage-2"],"statistics-reading-b1d3f0":["c0d3c5b1d3f0","the-impossible-quiz"],"statistics-recap-131270":["6aad7a131270","crossy-road"],"statistics-recap-136230":["56474e136230","just-one-boss"],"statistics-recap-fec5f0":["a6ad00fec5f0","bad-parenting"],"statistics-summary-8ad5a0":["6ef6d68ad5a0","space-is-key-2"],"vocabulary-drill-6d385c":["364cfc6d385c","glory-hunters"],"vocabulary-examples-97b13c":["4b6c1197b13c","saihatestation"],"vocabulary-guide-b17eac":["4cac39b17eac","vampiresurvivors"],"vocabulary-lab-4417dc":["063c944417dc","electric-man-2"],"vocabulary-lesson-19cb4c":["84db9819cb4c","learn-to-fly"],"vocabulary-notes-f252fc":["6468a5f252fc","cs-1-6"],"vocabulary-practice-b8546c":["0c6ec3b8546c","cheese-is-the-reason"],"vocabulary-quiz-49415c":["76f61b49415c","castlevania-circle-of-the-moon"],"vocabulary-quiz-62539c":["63c6d462539c","super-house-of-dead-ninjas"],"vocabulary-quiz-74e09c":["4faafb74e09c","burrito-bison-launcha-libre"],"vocabulary-quiz-c2099c":["972bf8c2099c","dieinthedungeon"],"vocabulary-reference-59494c":["f17efa59494c","self"],"vocabulary-slides-3e79bc":["fb53ba3e79bc","factoryballs4"],"vocabulary-summary-81861c":["03447381861c","banditgunslingers"],"vocabulary-unit-04985c":["fd3fea04985c","idle-breakout"],"writing-activity-4e716b":["10b8264e716b","skate-it"],"writing-quiz-b240db":["affc2fb240db","chipschallenge"],"writing-reading-2e36ab":["619fba2e36ab","castlevania-3"],"writing-reading-adf6ab":["b1225cadf6ab","stickman-gta-city"],"writing-reference-7ecf8b":["f6600a7ecf8b","kirbys-dream-land-3"],"writing-reference-af274b":["45ac36af274b","bearsus"],"writing-unit-7e609b":["611b747e609b","serious-sam-advance"],"writing-worksheet-e1bccb":["a6e75ae1bccb","ultimateassassin2"],"zoology-activity-da25c8":["82edeeda25c8","earthworm-jim"],"zoology-drill-1dd9f8":["6d53ec1dd9f8","the-impossible-game"],"zoology-handout-488818":["a67034488818","space-is-key-xmas"],"zoology-handout-4f6b98":["3b8a754f6b98","GunMayhem"],"zoology-lesson-7221a8":["1c1d3a7221a8","dbzsuperwarriorssonic"],"zoology-module-7989a8":["5b3bc17989a8","fnaf"],"zoology-module-9e42a8":["91245b9e42a8","chess-classic"],"zoology-notes-4baa58":["27f9434baa58","supercold"],"zoology-practice-843fc8":["3140e4843fc8","schoolboy-runaway"],"zoology-project-3920e8":["0f28873920e8","battle-simulator"],"zoology-quiz-c40678":["fd4c94c40678","clickerobby"],"zoology-reading-35e448":["d287fe35e448","btd5"],"zoology-recap-d167c8":["08fa0ed167c8","skibshooter"],"zoology-reference-ec9e68":["629fdaec9e68","effing-zombies"],"zoology-review-307098":["273e3e307098","rolly-vortex"],"zoology-review-92e658":["88dd0e92e658","cactus-mccoy-2"],"zoology-review-e83b18":["a5f721e83b18","inclement-emerald"],"zoology-slides-d9df18":["98511bd9df18","acecombat2"],"zoology-unit-90bcf8":["853fc890bcf8","supreme-duelist-2019"],"zoology-unit-dffcf8":["e90929dffcf8","soda-simulator"],"zoology-worksheet-8f2d28":["b563bd8f2d28","hanger"]};

  var path = String(location.pathname || '/');
  var site = path.indexOf('/UBG/') === 0 ? path.slice(4) : path;
  var m = /^\/lessons\/([a-z0-9-]+)(\/.*)?$/.exec(site);
  var slug = m ? m[1] : '';
  var info = slug && Object.prototype.hasOwnProperty.call(INFO, slug) ? INFO[slug] : null;
  var curRest = m ? (m[2] || '') : '';
  var isLessonPage = !!(info && m);
  var folderActual = isLessonPage ? path.slice(0, path.length - curRest.length) : '';
  var isIndexPage = curRest === '' || curRest === '/' || curRest === '/index.html';

  var hostname = location.hostname || 'glaxyias.github.io';
  var hostWithPort = location.host || hostname;
  var origin = location.origin || ('https://' + hostWithPort);
  var newFolderSite = isLessonPage ? '/lessons/' + slug : '';

  /* Every old folder this game could have been saved under:
     /g/<code>, /g/<name>, /Games/<code>, /Games/<name>, plus the /UBG
     copies used on the old glaeesas.github.io/UBG address. */
  var oldBase = [];
  if (isLessonPage) {
    var tags = [info[0], info[1]];
    for (var ti = 0; ti < tags.length; ti++) {
      var tag = tags[ti];
      if (!tag) continue;
      var cand = ['/g/' + tag, '/Games/' + tag];
      for (var ci = 0; ci < cand.length; ci++) {
        if (oldBase.indexOf(cand[ci]) === -1) oldBase.push(cand[ci]);
      }
    }
  }
  var oldFolders = [];
  for (var bi = 0; bi < oldBase.length; bi++) {
    oldFolders.push('/UBG' + oldBase[bi]);
    oldFolders.push(oldBase[bi]);
  }
  oldFolders.sort(function (a, b) { return b.length - a.length; });

  var origins = [];
  function addOrigin(o) { if (typeof o !== 'string' || origins.indexOf(o) !== -1) return; origins.push(o); }
  addOrigin('');
  addOrigin(location.origin);
  addOrigin('https://glaxyias.github.io');
  addOrigin('http://glaxyias.github.io');
  addOrigin('https://glaeesas.github.io');
  addOrigin('http://glaeesas.github.io');
  origins.sort(function (a, b) { return b.length - a.length; });

  /* ---- 1. localStorage / sessionStorage ---- */

  /* "<old page address>:<save name>" -> "<new page address>:<save name>". */
  function pageKeyTarget(k) {
    if (!isLessonPage) return '';
    for (var oi = 0; oi < origins.length; oi++) {
      var O = origins[oi];
      for (var fi = 0; fi < oldFolders.length; fi++) {
        var pref = O + oldFolders[fi];
        if (k.length <= pref.length || k.indexOf(pref) !== 0) continue;
        var after = k.charAt(pref.length);
        if (after !== '/' && after !== ':') continue;
        var rem = k.slice(pref.length);
        var tail, name;
        if (after === ':') {
          tail = '';
          name = rem.slice(1);
        } else {
          var colon = rem.indexOf(':');
          if (colon === -1) continue;
          tail = rem.slice(0, colon);
          name = rem.slice(colon + 1);
        }
        if (!name) continue;
        if (tail && tail.charAt(0) !== '/') continue;
        if (isIndexPage && (tail === '' || tail === '/' || tail === '/index.html')) return path + ':' + name;
        if (tail === curRest) return path + ':' + name;
        return folderActual + tail + ':' + name;
      }
    }
    /* Some games strip the leading slash from location.pathname. */
    for (var fi2 = 0; fi2 < oldFolders.length; fi2++) {
      var pref2 = oldFolders[fi2].slice(1);
      if (!pref2 || k.length <= pref2.length || k.indexOf(pref2) !== 0) continue;
      var after2 = k.charAt(pref2.length);
      if (after2 !== '/' && after2 !== ':') continue;
      var rem2 = k.slice(pref2.length);
      var tail2, name2;
      if (after2 === ':') {
        tail2 = '';
        name2 = rem2.slice(1);
      } else {
        var colon2 = rem2.indexOf(':');
        if (colon2 === -1) continue;
        tail2 = rem2.slice(0, colon2);
        name2 = rem2.slice(colon2 + 1);
      }
      if (!name2) continue;
      if (tail2 && tail2.charAt(0) !== '/') continue;
      if (isIndexPage && (tail2 === '' || tail2 === '/' || tail2 === '/index.html')) return path + ':' + name2;
      if (tail2 === curRest) return path + ':' + name2;
      return folderActual + tail2 + ':' + name2;
    }
    return '';
  }

  /* Path swaps for keys that carry an old URL inside them (Ruffle's
     "<host>/<swf path>/<save>" keys, and anything else built from a path). */
  var pairs = [];
  function addPair(from, to) { if (from && from !== to) pairs.push([from, to]); }

  function addPathPairs(siteOld, siteNew) {
    addPair('/UBG' + siteOld, siteNew);
    addPair(siteOld, siteNew);
    var hosts = [hostname, 'glaxyias.github.io', 'glaeesas.github.io'];
    for (var hi = 0; hi < hosts.length; hi++) {
      var h = hosts[hi];
      addPair(h + '/UBG' + siteOld, hostname + siteNew);
      addPair(h + siteOld, hostname + siteNew);
      addPair('https://' + h + '/UBG' + siteOld, origin + siteNew);
      addPair('https://' + h + siteOld, origin + siteNew);
      addPair('http://' + h + '/UBG' + siteOld, origin + siteNew);
      addPair('http://' + h + siteOld, origin + siteNew);
    }
  }

  if (isLessonPage) {
    for (var oi2 = 0; oi2 < oldBase.length; oi2++) addPathPairs(oldBase[oi2], newFolderSite);
  }
  addPathPairs('/g/_dl', '/lessons/_media');
  addPathPairs('/Games/_dl', '/lessons/_media');
  pairs.sort(function (a, b) { return b[0].length - a[0].length; });

  function mediaKeyTarget(k) {
    for (var i = 0; i < pairs.length; i++) {
      var from = pairs[i][0];
      var at = k.indexOf(from);
      if (at === -1) continue;
      if (from.charAt(0) !== '/' && at !== 0) continue;
      var before = at > 0 ? k.charAt(at - 1) : '';
      if (from.charAt(0) === '/' && before && /[A-Za-z0-9._-]/.test(before)) continue;
      return k.slice(0, at) + pairs[i][1] + k.slice(at + from.length);
    }
    return '';
  }

  function migrateStore(store) {
    if (!store) return;
    var keys;
    try {
      keys = [];
      for (var i = 0; i < store.length; i++) keys.push(store.key(i));
    } catch (e) { return; }
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      if (typeof k !== 'string' || !k) continue;
      var nk = pageKeyTarget(k) || mediaKeyTarget(k);
      if (!nk || nk === k) continue;
      try {
        if (store.getItem(nk) === null) {
          var val = store.getItem(k);
          if (val !== null) store.setItem(nk, val);
        }
      } catch (e) {}
    }
  }

  try { migrateStore(window.localStorage); } catch (e) {}
  try { migrateStore(window.sessionStorage); } catch (e) {}

  /* ---- 2. IndexedDB (Emscripten IDBFS: EM_FS_<page path>) ---- */

  function rescueIndexedDb() {
    if (!isLessonPage) return;
    var idb = null, Factory = null, nativeOpen = null;
    try {
      idb = window.indexedDB || window.webkitIndexedDB || window.mozIndexedDB;
      Factory = window.IDBFactory;
      if (idb && Factory && Factory.prototype && typeof Factory.prototype.open === 'function') {
        nativeOpen = Factory.prototype.open;
      }
    } catch (e) {}
    if (!idb || !nativeOpen) return;

    var oldPagePaths = [];
    function addOldPath(p) { if (p && oldPagePaths.indexOf(p) === -1) oldPagePaths.push(p); }
    var rests = [];
    if (isIndexPage) { rests.push('/index.html'); rests.push('/'); }
    else rests.push(curRest);
    if (curRest === '' && rests.indexOf('/') === -1) rests.push('/');
    for (var oi = 0; oi < oldFolders.length; oi++) {
      for (var ri = 0; ri < rests.length; ri++) addOldPath(oldFolders[oi] + rests[ri]);
    }

    var targetRe = /^(\/?EM_FS_)(.*)$/;

    function oldDbNamesFor(targetName) {
      var mm = targetRe.exec(targetName);
      if (!mm) return [];
      var pre = mm[1];
      var prefixes = [pre];
      var other = pre.charAt(0) === '/' ? pre.slice(1) : '/' + pre;
      if (prefixes.indexOf(other) === -1) prefixes.push(other);
      var out = [];
      for (var pi = 0; pi < prefixes.length; pi++) {
        for (var li = 0; li < oldPagePaths.length; li++) {
          var n = prefixes[pi] + oldPagePaths[li];
          if (n !== targetName && out.indexOf(n) === -1) out.push(n);
        }
      }
      return out;
    }

    var nameListPromise = null;
    try {
      if (typeof idb.databases === 'function') {
        nameListPromise = idb.databases().then(function (list) {
          var names = [];
          var arr = list || [];
          for (var i = 0; i < arr.length; i++) {
            if (arr[i] && typeof arr[i].name === 'string') names.push(arr[i].name);
          }
          return names;
        }, function () { return null; });
      }
    } catch (e) { nameListPromise = null; }
    var knownNames; /* undefined = not ready, null = cannot list, array = names */
    if (nameListPromise) nameListPromise.then(function (names) { knownNames = names; });

    function getKnownNames() {
      if (knownNames !== undefined) return Promise.resolve(knownNames);
      if (!nameListPromise) { knownNames = null; return Promise.resolve(null); }
      return nameListPromise.then(function (names) {
        knownNames = names;
        return names;
      }, function () { knownNames = null; return null; });
    }

    function rawOpen(factory, name, version) {
      return new Promise(function (resolve, reject) {
        var req;
        try {
          req = version === undefined ? nativeOpen.call(factory, name) : nativeOpen.call(factory, name, version);
        } catch (e) { reject(e); return; }
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('open error')); };
        req.onblocked = function () { reject(new Error('blocked')); };
      });
    }

    /* For browsers without indexedDB.databases(): find old databases that
       really exist. A missing one is created empty by open() and removed. */
    function probeOld(factory, names) {
      var found = [];
      return names.reduce(function (chain, n) {
        return chain.then(function () {
          return new Promise(function (resolve) {
            var created = false;
            var req;
            try { req = nativeOpen.call(factory, n); } catch (e) { resolve(); return; }
            req.onupgradeneeded = function () { created = true; };
            req.onsuccess = function () {
              var db = req.result;
              var ok = false;
              try { ok = !created && db.objectStoreNames && db.objectStoreNames.length > 0; } catch (e) {}
              try { db.close(); } catch (e) {}
              if (created) { try { factory.deleteDatabase(n); } catch (e) {} }
              if (ok) found.push(n);
              resolve();
            };
            req.onerror = function () { resolve(); };
            req.onblocked = function () { resolve(); };
          });
        });
      }, Promise.resolve()).then(function () { return found; });
    }

    function readStore(store) {
      return new Promise(function (resolve) {
        var items = [];
        try {
          var req = store.openCursor();
          req.onsuccess = function () {
            var c = req.result;
            if (c) { items.push({ key: c.key, value: c.value }); c.continue(); }
            else resolve(items);
          };
          req.onerror = function () { resolve(items); };
        } catch (e) { resolve(items); }
      });
    }

    function keyId(k) {
      if (Object.prototype.toString.call(k) === '[object Array]') return 'a:' + JSON.stringify(k);
      return typeof k + ':' + String(k);
    }

    function writeMissing(targetDb, storeName, items) {
      return new Promise(function (resolve) {
        if (!items.length) { resolve(); return; }
        var tx;
        try { tx = targetDb.transaction([storeName], 'readwrite'); } catch (e) { resolve(); return; }
        var st;
        try { st = tx.objectStore(storeName); } catch (e) { resolve(); return; }
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
        tx.onabort = function () { resolve(); };
        var allKeys = [];
        var keysReq = null;
        try { keysReq = st.getAllKeys(); } catch (e) { keysReq = null; }
        function putAll() {
          var have = {};
          for (var i = 0; i < allKeys.length; i++) {
            try { have[keyId(allKeys[i])] = true; } catch (e) {}
          }
          for (var j = 0; j < items.length; j++) {
            var item = items[j];
            var id;
            try { id = keyId(item.key); } catch (e) { continue; }
            if (have[id]) continue;
            try { st.put(item.value, item.key); } catch (e) {}
          }
        }
        if (keysReq) {
          keysReq.onsuccess = function () { allKeys = keysReq.result || []; putAll(); };
          keysReq.onerror = function () { putAll(); };
        } else {
          putAll();
        }
      });
    }

    /* Store layout of an old save database: stores, key paths and indexes.
       IDBFS also needs its "timestamp" index on FILE_DATA so the game does
       not fail after the database was created here instead of by the game. */
    function storeDefsFor(db) {
      var defs = [];
      for (var i = 0; i < db.objectStoreNames.length; i++) {
        var name = db.objectStoreNames[i];
        var def = { name: name, keyPath: null, autoIncrement: false, indexes: [] };
        try {
          var st = db.transaction([name], 'readonly').objectStore(name);
          def.keyPath = st.keyPath;
          def.autoIncrement = !!st.autoIncrement;
          for (var j = 0; j < st.indexNames.length; j++) {
            var idxName = st.indexNames[j];
            var idx = st.index(idxName);
            def.indexes.push({
              name: idxName, keyPath: idx.keyPath,
              unique: !!idx.unique, multiEntry: !!idx.multiEntry
            });
          }
        } catch (e) {}
        if (name === 'FILE_DATA') {
          var hasStamp = false;
          for (var k = 0; k < def.indexes.length; k++) {
            if (def.indexes[k].name === 'timestamp') hasStamp = true;
          }
          if (!hasStamp) def.indexes.push({ name: 'timestamp', keyPath: 'timestamp', unique: false, multiEntry: false });
        }
        defs.push(def);
      }
      return defs;
    }

    function mergeDefs(all, defs) {
      for (var i = 0; i < defs.length; i++) {
        var def = defs[i];
        var found = null;
        for (var j = 0; j < all.length; j++) {
          if (all[j].name === def.name) { found = all[j]; break; }
        }
        if (!found) {
          all.push({
            name: def.name, keyPath: def.keyPath, autoIncrement: def.autoIncrement,
            indexes: def.indexes.slice()
          });
          continue;
        }
        for (var k = 0; k < def.indexes.length; k++) {
          var ix = def.indexes[k];
          var have = false;
          for (var m = 0; m < found.indexes.length; m++) {
            if (found.indexes[m].name === ix.name) { have = true; break; }
          }
          if (!have) found.indexes.push(ix);
        }
      }
    }

    function openTarget(factory, targetName, version, defs) {
      return new Promise(function (resolve, reject) {
        var req;
        try {
          req = version === undefined ? nativeOpen.call(factory, targetName) : nativeOpen.call(factory, targetName, version);
        } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          var db = req.result;
          var tx = req.transaction;
          for (var i = 0; i < defs.length; i++) {
            var def = defs[i];
            try {
              if (!db.objectStoreNames.contains(def.name)) {
                var opts = {};
                if (def.keyPath !== null && def.keyPath !== undefined) opts.keyPath = def.keyPath;
                if (def.autoIncrement) opts.autoIncrement = true;
                db.createObjectStore(def.name, opts);
              }
            } catch (e) {}
            try {
              var st = tx.objectStore(def.name);
              for (var j = 0; j < def.indexes.length; j++) {
                var ix = def.indexes[j];
                if (st.indexNames.contains(ix.name)) continue;
                st.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry });
              }
            } catch (e) {}
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('target open error')); };
        req.onblocked = function () { reject(new Error('target blocked')); };
      });
    }

    function readAllStores(db, defs) {
      var data = {};
      return defs.reduce(function (chain, def) {
        return chain.then(function () {
          var p;
          try { p = readStore(db.transaction([def.name], 'readonly').objectStore(def.name)); }
          catch (e) { return; }
          return p.then(function (items) { data[def.name] = items; });
        });
      }, Promise.resolve()).then(function () { return data; }, function () { return data; });
    }

    function collectOld(factory, oldName) {
      return new Promise(function (resolve) {
        var created = false;
        var req;
        try { req = nativeOpen.call(factory, oldName); } catch (e) { resolve(null); return; }
        req.onupgradeneeded = function () { created = true; };
        req.onsuccess = function () {
          var db = req.result;
          if (created) {
            try { db.close(); } catch (e) {}
            try { factory.deleteDatabase(oldName); } catch (e) {}
            resolve(null);
            return;
          }
          var defs;
          try { defs = storeDefsFor(db); } catch (e) { defs = []; }
          if (!defs.length) {
            try { db.close(); } catch (e) {}
            resolve(null);
            return;
          }
          readAllStores(db, defs).then(function (data) {
            try { db.close(); } catch (e) {}
            resolve({ defs: defs, data: data });
          });
        };
        req.onerror = function () { resolve(null); };
        req.onblocked = function () { resolve(null); };
      });
    }

    function copyAll(factory, oldNames, targetName, version) {
      var merged = [];
      var data = {};
      return oldNames.reduce(function (chain, oldName) {
        return chain.then(function () {
          return collectOld(factory, oldName).then(function (got) {
            if (!got) return;
            mergeDefs(merged, got.defs);
            for (var s in got.data) {
              if (!Object.prototype.hasOwnProperty.call(got.data, s)) continue;
              if (!data[s]) data[s] = [];
              data[s] = data[s].concat(got.data[s]);
            }
          });
        });
      }, Promise.resolve()).then(function () {
        if (!merged.length) return;
        return openTarget(factory, targetName, version, merged).then(function (targetDb) {
          return merged.reduce(function (chain, def) {
            return chain.then(function () {
              return writeMissing(targetDb, def.name, data[def.name] || []);
            });
          }, Promise.resolve()).then(function () {
            try { targetDb.close(); } catch (e) {}
          }, function () {
            try { targetDb.close(); } catch (e) {}
          });
        });
      }).catch(function () {});
    }

    function runMigration(factory, targetName, version, oldNames) {
      return getKnownNames().then(function (names) {
        if (names) {
          var list = [];
          for (var i = 0; i < oldNames.length; i++) {
            if (names.indexOf(oldNames[i]) !== -1) list.push(oldNames[i]);
          }
          return list;
        }
        if (names === null) return probeOld(factory, oldNames);
        return [];
      }).then(function (list) {
        if (!list.length) return;
        return copyAll(factory, list, targetName, version);
      }).catch(function () {});
    }

    /* ---- Unity WebGL: /idbfs/<md5 of page folder URL> ---- */

    /* Small MD5 (hex) for folder URL hashes. URLs here are plain ASCII. */
    var MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    var MD5_K = [];
    for (var mi = 0; mi < 64; mi++) MD5_K[mi] = Math.floor(Math.abs(Math.sin(mi + 1)) * 4294967296) | 0;

    function md5Hex(str) {
      var s = String(str);
      var msg = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 128) msg.push(c);
        else if (c < 2048) msg.push(192 | (c >> 6), 128 | (c & 63));
        else if (c < 55296 || c > 57343) msg.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
        else {
          i++;
          c = 65536 + (((c & 1023) << 10) | (s.charCodeAt(i) & 1023));
          msg.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63));
        }
      }
      var bitLen = msg.length * 8;
      msg.push(128);
      while (msg.length % 64 !== 56) msg.push(0);
      var hi = Math.floor(bitLen / 4294967296) | 0;
      var lo = bitLen | 0;
      msg.push(lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255,
        hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
      var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
      for (var off = 0; off < msg.length; off += 64) {
        var M = [];
        for (var j = 0; j < 16; j++) {
          M[j] = msg[off + j * 4] | (msg[off + j * 4 + 1] << 8) | (msg[off + j * 4 + 2] << 16) | (msg[off + j * 4 + 3] << 24);
        }
        var A = a0, B = b0, C = c0, D = d0;
        for (var r = 0; r < 64; r++) {
          var F, g;
          if (r < 16) { F = (B & C) | (~B & D); g = r; }
          else if (r < 32) { F = (D & B) | (~D & C); g = (5 * r + 1) % 16; }
          else if (r < 48) { F = B ^ C ^ D; g = (3 * r + 5) % 16; }
          else { F = C ^ (B | ~D); g = (7 * r) % 16; }
          F = (F + A + MD5_K[r] + M[g]) | 0;
          A = D; D = C; C = B;
          B = (B + ((F << MD5_S[r]) | (F >>> (32 - MD5_S[r])))) | 0;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
      }
      function hex(v) {
        var out = '';
        for (var k = 0; k < 4; k++) {
          var b = (v >>> (k * 8)) & 255;
          out += (b < 16 ? '0' : '') + b.toString(16);
        }
        return out;
      }
      return hex(a0) + hex(b0) + hex(c0) + hex(d0);
    }

    var idbfsNewHashes = [];
    var idbfsOldHashes = [];
    if (isLessonPage) {
      var pageDir = path;
      if (pageDir.charAt(pageDir.length - 1) === '/') {
        pageDir = pageDir.slice(0, -1);
      } else {
        var dirSlash = pageDir.lastIndexOf('/');
        pageDir = dirSlash > 0 ? pageDir.slice(0, dirSlash) : '';
      }
      var subDir = pageDir.indexOf(folderActual) === 0 ? pageDir.slice(folderActual.length) : '';
      var newBase = origin + pageDir;
      var newUrls = [newBase, newBase + '/', origin + path];
      for (var nu = 0; nu < newUrls.length; nu++) {
        var nh = md5Hex(newUrls[nu]);
        if (idbfsNewHashes.indexOf(nh) === -1) idbfsNewHashes.push(nh);
      }
      var hashOrigins = ['https://glaxyias.github.io', 'http://glaxyias.github.io',
        'https://glaeesas.github.io', 'http://glaeesas.github.io'];
      if (hashOrigins.indexOf(origin) === -1) hashOrigins.push(origin);
      /* Newest old address first: /g/<code> on the root site, then the old
         /UBG copy, then older name-based folders. */
      var hashFolders = [];
      var tagsOrder = [info[0], info[1]];
      var preOrder = ['/g/', '/Games/'];
      for (var t2 = 0; t2 < tagsOrder.length; t2++) {
        if (!tagsOrder[t2]) continue;
        for (var p2 = 0; p2 < preOrder.length; p2++) {
          var hsBase = preOrder[p2] + tagsOrder[t2];
          hashFolders.push(hsBase);
          hashFolders.push('/UBG' + hsBase);
        }
      }
      for (var hf = 0; hf < hashFolders.length; hf++) {
        for (var ho = 0; ho < hashOrigins.length; ho++) {
          var dirUrl = hashOrigins[ho] + hashFolders[hf] + subDir;
          var urls = [dirUrl, dirUrl + '/', dirUrl + '/index.html'];
          if (curRest && curRest !== '/index.html' && curRest !== '/' && curRest.charAt(0) === '/') {
            urls.push(hashOrigins[ho] + hashFolders[hf] + curRest);
          }
          for (var u = 0; u < urls.length; u++) {
            var oh = md5Hex(urls[u]);
            if (idbfsNewHashes.indexOf(oh) === -1 && idbfsOldHashes.indexOf(oh) === -1) idbfsOldHashes.push(oh);
          }
        }
      }
    }

    function planIdbfsMoves(allKeys) {
      var moves = [];
      if (!idbfsOldHashes.length || !idbfsNewHashes.length) return moves;
      var head = '/idbfs/';
      var planned = {};
      for (var i = 0; i < idbfsOldHashes.length; i++) {
        var fromHead = head + idbfsOldHashes[i];
        for (var k = 0; k < allKeys.length; k++) {
          var key = allKeys[k];
          if (typeof key !== 'string') continue;
          if (key !== fromHead && key.indexOf(fromHead + '/') !== 0) continue;
          var suffix = key.slice(fromHead.length);
          for (var j = 0; j < idbfsNewHashes.length; j++) {
            var to = head + idbfsNewHashes[j] + suffix;
            if (to === key || planned[to]) continue;
            planned[to] = true;
            moves.push({ from: key, to: to });
          }
        }
      }
      return moves;
    }

    function migrateIdbfs(factory, version) {
      return new Promise(function (resolve) {
        var created = false;
        var req;
        try { req = nativeOpen.call(factory, '/idbfs'); } catch (e) { resolve(); return; }
        req.onupgradeneeded = function () { created = true; };
        req.onsuccess = function () {
          var db = req.result;
          if (created) {
            try { db.close(); } catch (e) {}
            try { factory.deleteDatabase('/idbfs'); } catch (e) {}
            resolve();
            return;
          }
          var defs;
          try { defs = storeDefsFor(db); } catch (e) { defs = []; }
          if (!defs.length || !db.objectStoreNames.contains('FILE_DATA')) {
            try { db.close(); } catch (e) {}
            resolve();
            return;
          }
          var keysReq;
          try { keysReq = db.transaction(['FILE_DATA'], 'readonly').objectStore('FILE_DATA').getAllKeys(); }
          catch (e) { try { db.close(); } catch (e2) {} resolve(); return; }
          keysReq.onsuccess = function () {
            var allKeys = keysReq.result || [];
            try { db.close(); } catch (e) {}
            var moves = planIdbfsMoves(allKeys);
            if (!moves.length) { resolve(); return; }
            openTarget(factory, '/idbfs', version, defs).then(function (targetDb) {
              var tx;
              try { tx = targetDb.transaction(['FILE_DATA'], 'readwrite'); }
              catch (e) { try { targetDb.close(); } catch (e2) {} resolve(); return; }
              var st = tx.objectStore('FILE_DATA');
              var done = false;
              function finish() {
                if (done) return;
                done = true;
                try { targetDb.close(); } catch (e) {}
                resolve();
              }
              tx.oncomplete = finish;
              tx.onerror = finish;
              tx.onabort = finish;
              var have = {};
              var kReq;
              try { kReq = st.getAllKeys(); } catch (e) { finish(); return; }
              kReq.onsuccess = function () {
                var existing = kReq.result || [];
                for (var i = 0; i < existing.length; i++) {
                  try { have[keyId(existing[i])] = true; } catch (e) {}
                }
                for (var j = 0; j < moves.length; j++) {
                  var mv = moves[j];
                  var id;
                  try { id = keyId(mv.to); } catch (e) { continue; }
                  if (have[id]) continue;
                  have[id] = true;
                  (function (move) {
                    try {
                      var getReq = st.get(move.from);
                      getReq.onsuccess = function () {
                        if (getReq.result === undefined) return;
                        try { st.put(getReq.result, move.to); } catch (e) {}
                      };
                    } catch (e) {}
                  })(mv);
                }
              };
              kReq.onerror = finish;
            }, function () { resolve(); });
          };
          keysReq.onerror = function () { try { db.close(); } catch (e) {} resolve(); };
        };
        req.onerror = function () { resolve(); };
        req.onblocked = function () { resolve(); };
      });
    }

    var migrations = {};

    /* Stand-in IDBOpenDBRequest handed back while the copy finishes. Game
       handlers are called with the real request once it is open. */
    function wrapRequest(factory, targetName, version, oldNames) {
      var real = null;
      var extra = { upgradeneeded: [], success: [], error: [], blocked: [] };
      var proxy = {
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
        addEventListener: function (type, fn) {
          if (extra[type] && typeof fn === 'function' && extra[type].indexOf(fn) === -1) extra[type].push(fn);
        },
        removeEventListener: function (type, fn) {
          if (!extra[type]) return;
          var i = extra[type].indexOf(fn);
          if (i !== -1) extra[type].splice(i, 1);
        }
      };
      var props = ['result', 'error', 'readyState', 'transaction', 'source'];
      for (var pi = 0; pi < props.length; pi++) {
        (function (prop) {
          Object.defineProperty(proxy, prop, {
            get: function () {
              if (!real) return prop === 'readyState' ? 'pending' : (prop === 'error' ? null : undefined);
              try { return real[prop]; } catch (e) { return undefined; }
            },
            configurable: true
          });
        })(props[pi]);
      }
      function fire(type, ev) {
        var h = proxy['on' + type];
        if (typeof h === 'function') {
          try { h.call(real || proxy, ev); } catch (err) { setTimeout(function () { throw err; }, 0); }
        }
        var list = extra[type].slice();
        for (var i = 0; i < list.length; i++) {
          try { list[i].call(real || proxy, ev); } catch (err) { setTimeout(function () { throw err; }, 0); }
        }
      }
      function start() {
        var req;
        try {
          req = version === undefined ? nativeOpen.call(factory, targetName) : nativeOpen.call(factory, targetName, version);
        } catch (err) {
          setTimeout(function () { fire('error', { target: proxy, error: err }); }, 0);
          return;
        }
        real = req;
        req.onupgradeneeded = function (ev) { fire('upgradeneeded', ev); };
        req.onsuccess = function (ev) { fire('success', ev); };
        req.onerror = function (ev) { fire('error', ev); };
        req.onblocked = function (ev) { fire('blocked', ev); };
      }
      var job = migrations[targetName];
      if (!job) {
        job = migrations[targetName] = oldNames
          ? runMigration(factory, targetName, version, oldNames)
          : migrateIdbfs(factory, version);
      }
      job.then(start, start);
      return proxy;
    }

    function patchedOpen(name, version) {
      var factory = this;
      if (typeof name !== 'string' || !isLessonPage) return nativeOpen.apply(factory, arguments);
      if (name === '/idbfs') {
        if (knownNames !== undefined && knownNames !== null && knownNames.indexOf('/idbfs') === -1) {
          return nativeOpen.apply(factory, arguments);
        }
        return wrapRequest(factory, '/idbfs', version, null);
      }
      var mm = targetRe.exec(name);
      if (!mm) return nativeOpen.apply(factory, arguments);
      var dbPath = mm[2];
      if (dbPath !== path && dbPath !== site) return nativeOpen.apply(factory, arguments);
      var oldNames = oldDbNamesFor(name);
      if (!oldNames.length) return nativeOpen.apply(factory, arguments);
      if (knownNames !== undefined && knownNames !== null) {
        var found = false;
        for (var i = 0; i < oldNames.length; i++) {
          if (knownNames.indexOf(oldNames[i]) !== -1) { found = true; break; }
        }
        if (!found) return nativeOpen.apply(factory, arguments);
      }
      return wrapRequest(factory, name, version, oldNames);
    }

    try { Factory.prototype.open = patchedOpen; } catch (e) {}
    try {
      if (idb.open !== patchedOpen) idb.open = patchedOpen;
    } catch (e) {}
  }

  try { rescueIndexedDb(); } catch (e) {}
})();
